import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Dataset, Forge, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ObjectDatabaseService } from '@quarry/ontology-microservice/services/holocron/object-database/object-database.service';
import { TabularDB } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.db';
import { OntologyHarness } from '../support/ontology-fixtures';

const MAIN = Foundations.MAIN_BRANCH;

type Row = { id: string; name: string | null; status: string | null; age: number | null };

const connect = (url: string) => new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: url, max: 1 }) }) });

let lastSequence = 0;

const NO_CATCH_UP = async (): Promise<Ontology.Edit[]> => [];

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));


// A type's generations and the edits applied to them: an action's at once on the live one, and the catch-up edits on a
// new one before it goes live, under the family's lock. Which one is live is holocron.generation's, in the main
// database.
describe('generations and their edits', () => {

    let harness:        OntologyHarness;
    let objectDatabase: ObjectDatabaseService;
    let index:          Kysely<unknown>;
    let main:           Kysely<unknown>;
    let user:           Principal.User;
    let projectRid:     Library.Project.Rid;
    let people:         Dataset.Rid;

    beforeAll(async () => {
        harness        = await OntologyHarness.start();
        objectDatabase = harness.get(ObjectDatabaseService);
        index          = connect(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!);
        main           = connect(process.env.DATABASE_URL!);
        user           = await harness.createUser();
        projectRid     = await harness.createProject(user);
        people         = await harness.createDataset(user, projectRid, 'people', 'id,name,status,age\na,Ada,ACTIVE,36\n');
    });

    afterAll(async () => {
        await index.destroy();
        await main.destroy();
        await harness.stop();
    });

    async function createObjectType(): Promise<Ontology.ObjectType> {
        const apiName = `Person${Math.floor(Math.random() * 1e9)}`;
        const { objectType } = await harness.objectTypes.create(user, Ontology.API.ObjectType.Create.Request.parse({
            parentRid:         projectRid,
            name:              apiName,
            description:       null,
            apiName,
            pluralDisplayName: 'People',
            ui:                { icon: 'person', color: 'blue' },
            backingDatasetRid: people,
            primaryKey:        'id',
            titleProperty:     'name',
            properties: {
                id:     { displayName: 'ID', description: null, type: 'string', column: 'id' },
                name:   { displayName: 'Name', description: null, type: 'string', column: 'name' },
                status: { displayName: 'Status', description: null, type: 'string', column: 'status' },
                age:    { displayName: 'Age', description: null, type: 'long', column: 'age' },
            },
        }));

        return objectType;
    }

    // One edit of the object type, next in its queue.
    const newEdit = (objectType: Ontology.ObjectType, kind: Ontology.Edit['kind'], primaryKey: string, properties: Record<string, unknown> = {}): Ontology.Edit => ({
        rid:           Ontology.Edit.createRid(),
        sequence:      ++lastSequence as Ontology.Edit['sequence'],
        actionTypeRid: Foundations.Rid.create('ontology', 'action-type') as Ontology.Edit['actionTypeRid'],
        objectTypeRid: objectType.rid,
        primaryKey:    primaryKey as Ontology.Edit['primaryKey'],
        kind,
        properties:    properties as Ontology.Edit['properties'],
        createdBy:     user.userRid,
        createdAt:     new Date(),
    });

    // The next generation opened, loaded with these rows the way a job inserts them, and committed with its lease.
    const commitGeneration = async (objectType: Ontology.ObjectType, rows: Row[], getCatchUpEdits = NO_CATCH_UP) => {
        const opened = await objectDatabase.openGeneration(objectType, Forge.Job.createRid());

        for (const { id, name, status, age } of rows)
            await sql`insert into ${sql.id('objects', opened.table)} (id, name, status, age) values (${id}, ${name}, ${status}, ${age})`.execute(index);

        await objectDatabase.commitGeneration(objectType, opened.lease, { datasetRid: people, sequence: 1 as Dataset.Sequence }, [], getCatchUpEdits);

        return opened;
    };

    const getLive = async (objectType: Ontology.ObjectType) => {
        const live = await objectDatabase.getLiveGenerations([objectType.rid], MAIN);

        return live[objectType.rid];
    };

    const readLive = async (objectType: Ontology.ObjectType): Promise<Row[]> => {
        const live = await getLive(objectType);

        if (!live)
            throw new Error('no live generation');

        const tableName = TabularDB.getTableName('ot', objectType.rid, live.generation);
        const { rows }  = await sql<Row>`select id, name, status, age::integer as age from ${sql.id('objects', tableName)} order by id`.execute(index);

        return rows;
    };

    // One type's edits, applied as an action's.
    const applyEdits = (objectType: Ontology.ObjectType, edits: Ontology.Edit[]) =>
        objectDatabase.applyEdits({ [objectType.rid]: objectType }, edits);

    const ADA: Row = { id: 'a', name: 'Ada', status: 'ACTIVE', age: 36 };
    const BO:  Row = { id: 'b', name: 'Bo',  status: 'ACTIVE', age: 40 };



    describe('committing a generation', () => {

        it('applies the catch-up edits before it goes live: a modify, a delete and a create', async () => {
            const objectType = await createObjectType();

            await commitGeneration(objectType, [ADA, BO], async () => [
                newEdit(objectType, 'modify', 'a', { status: 'INACTIVE' }),
                newEdit(objectType, 'delete', 'b'),
                newEdit(objectType, 'create', 'c', { id: 'c', name: 'Cy', status: 'ACTIVE' }),
            ]);

            expect(await readLive(objectType)).toEqual([
                { id: 'a', name: 'Ada', status: 'INACTIVE', age: 36 },
                { id: 'c', name: 'Cy',  status: 'ACTIVE',   age: null },
            ]);
        });

        it('records the dataset version it was loaded from and the job that built it; the old generation retires and its table goes', async () => {
            const objectType = await createObjectType();
            const first      = await commitGeneration(objectType, [ADA]);
            const second     = await commitGeneration(objectType, [ADA]);

            const { rows } = await sql<{ generation: number; status: string; source_sequence: number | null }>`
                select generation, status, source_sequence from holocron.generation
                where resource_rid = ${objectType.rid} order by generation`.execute(main);
            const { rows: tables } = await sql<{ tablename: string }>`
                select tablename from pg_tables where schemaname = 'objects' and tablename in (${first.table}, ${second.table})`.execute(index);

            expect(first.table).toMatch(/^ot_[0-9a-f]{32}_g1$/);
            expect(rows).toEqual([
                { generation: 1, status: 'retired', source_sequence: 1 },
                { generation: 2, status: 'live',    source_sequence: 1 },
            ]);
            expect(tables).toEqual([{ tablename: second.table }]);
        });
    });



    describe("applying an action's edits to the live generation", () => {

        it('a modify sets only the properties it names', async () => {
            const objectType = await createObjectType();

            await commitGeneration(objectType, [ADA]);
            await applyEdits(objectType, [newEdit(objectType, 'modify', 'a', { status: 'SUSPENDED' })]);

            expect(await readLive(objectType)).toEqual([{ id: 'a', name: 'Ada', status: 'SUSPENDED', age: 36 }]);
        });

        it('a create replaces the object whole: a property it leaves out is emptied', async () => {
            const objectType = await createObjectType();

            await commitGeneration(objectType, [ADA]);
            await applyEdits(objectType, [newEdit(objectType, 'create', 'a', { id: 'a', name: 'Ada II' })]);

            expect(await readLive(objectType)).toEqual([{ id: 'a', name: 'Ada II', status: null, age: null }]);
        });

        it('a delete removes the object, and a modify of one not there creates nothing', async () => {
            const objectType = await createObjectType();

            await commitGeneration(objectType, [ADA, BO]);
            await applyEdits(objectType, [
                newEdit(objectType, 'delete', 'b'),
                newEdit(objectType, 'modify', 'z', { status: 'GHOST' }),
            ]);

            expect(await readLive(objectType)).toEqual([ADA]);
        });

        it('applies its edits in order: a create, then a modify of the same object', async () => {
            const objectType = await createObjectType();

            await commitGeneration(objectType, []);
            await applyEdits(objectType, [
                newEdit(objectType, 'create', 'c', { id: 'c', name: 'Cy', status: 'ACTIVE' }),
                newEdit(objectType, 'modify', 'c', { age: 7 }),
            ]);

            expect(await readLive(objectType)).toEqual([{ id: 'c', name: 'Cy', status: 'ACTIVE', age: 7 }]);
        });

        it('on a type never indexed, applies nothing and throws nothing: its first build takes the edits in', async () => {
            const objectType = await createObjectType();

            await applyEdits(objectType, [newEdit(objectType, 'create', 'a', { id: 'a' })]);

            expect(await getLive(objectType)).toBeNull();
        });
    });



    describe("the family's lock", () => {

        it("holds an action's apply during a commit, which then lands on the new generation", async () => {
            const objectType = await createObjectType();

            await commitGeneration(objectType, [ADA]);

            // The commit's catch-up read runs once it holds the lock: it says so, then waits for the test.
            let reading!: () => void;
            let release!: () => void;

            const inCatchUp = new Promise<void>(resolve => reading = resolve);
            const released  = new Promise<void>(resolve => release = resolve);

            const committing = commitGeneration(objectType, [ADA], async () => {
                reading();
                await released;

                return [];
            });

            await inCatchUp;

            let applied = false;

            const applying = applyEdits(objectType, [newEdit(objectType, 'modify', 'a', { status: 'LOCKED' })])
                .then(() => { applied = true; });

            await sleep(300);
            expect(applied).toBe(false);

            release();
            await committing;
            await applying;

            const live = await getLive(objectType);

            expect(live?.generation).toBe(2);
            expect(await readLive(objectType)).toEqual([{ ...ADA, status: 'LOCKED' }]);
        });
    });
});
