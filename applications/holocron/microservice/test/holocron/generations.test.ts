import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Dataset, Forge, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { executeAsGenerationJob } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { SweepService } from '@quarry/platform-kernel/infra/sweep';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { HolocronHarness } from '../support/holocron-fixtures';

const MAIN    = Foundations.MAIN_BRANCH;
const KINETIC = Principal.SELF('ontology-kinetic');

type Row = { id: string; name: string | null; status: string | null; age: number | null };

const connect = (url: string) => new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: url, max: 1 }) }) });

let lastSequence = 0;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));


describe('generations and their edits', () => {

    const tablesByJob: Record<Forge.Job.Rid, string> = {};

    let harness:     HolocronHarness;
    let storage:     OntologyStorageService;
    let index:       Kysely<unknown>;
    let main:        Kysely<unknown>;
    let user:        Principal.User;
    let projectRid:  Library.Project.Rid;
    let people:      Dataset.Rid;

    beforeAll(async () => {
        harness     = await HolocronHarness.start();
        storage     = harness.get(OntologyStorageService);
        index       = connect(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!);
        main        = connect(process.env.DATABASE_URL!);
        user        = await harness.createUser();
        projectRid  = await harness.createProject(user);
        people      = await harness.createDataset(user, projectRid, 'people', 'id,name,status,age\na,Ada,ACTIVE,36\n');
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
    const commitGeneration = async (objectType: Ontology.ObjectType, rows: Row[]) => {
        const jobRid = Forge.Job.createRid();
        const opened = await storage.generations.open(objectType, jobRid, vi.fn());

        tablesByJob[jobRid] = opened.table;

        for (const { id, name, status, age } of rows)
            await sql`insert into ${sql.id('objects', opened.table)} (id, name, status, age) values (${id}, ${name}, ${status}, ${age})`.execute(index);

        const source = {
            datasetRid: people,
            sequence:   1 as Dataset.Sequence,
        };

        await executeAsGenerationJob(opened, 'select objects.populate_generation_search()');
        await storage.generations.commit(objectType, opened.lease, source, []);

        return opened;
    };

    const getLive = async (objectType: Ontology.ObjectType) => {
        const live = await storage.generations.getLive([objectType.rid], MAIN);

        return live[objectType.rid];
    };

    const readLive = async (objectType: Ontology.ObjectType): Promise<Row[]> => {
        const live = await getLive(objectType);

        if (!live)
            throw new Error('no live generation');

        const tableName = tablesByJob[live.jobRid];
        const { rows }  = await sql<Row>`select id, name, status, age::integer as age from ${sql.id('objects', tableName)} order by id`.execute(index);

        return rows;
    };

    // One type's edits, applied as an action's.
    const applyEdits = (objectType: Ontology.ObjectType, edits: Ontology.Edit[]) =>
        storage.generations.applyEdits({ [objectType.rid]: objectType }, edits);

    const ADA: Row = { id: 'a', name: 'Ada', status: 'ACTIVE', age: 36 };
    const BO:  Row = { id: 'b', name: 'Bo',  status: 'ACTIVE', age: 40 };



    describe('committing a generation', () => {

        it('applies the catch-up edits before it goes live: a modify, a delete and a create', async () => {
            const objectType = await createObjectType();

            const edits = await storage.editQueue.append(KINETIC, [
                newEdit(objectType, 'modify', 'a', { status: 'INACTIVE' }),
                newEdit(objectType, 'delete', 'b'),
                newEdit(objectType, 'create', 'c', { id: 'c', name: 'Cy', status: 'ACTIVE' }),
            ]);

            await commitGeneration(objectType, [ADA, BO]);

            expect(await storage.editQueue.list(user, objectType.rid)).toEqual(edits);
            expect(await readLive(objectType)).toEqual([
                { id: 'a', name: 'Ada', status: 'INACTIVE', age: 36 },
                { id: 'c', name: 'Cy',  status: 'ACTIVE',   age: null },
            ]);
        });

        it('promotes before cleanup and wakes the sweep only when a generation retires', async () => {
            const objectType = await createObjectType();
            const ping       = vi.spyOn(harness.get(SweepService), 'ping');

            try {
                const first = await commitGeneration(objectType, [ADA]);

                expect(ping).not.toHaveBeenCalled();

                const second = await commitGeneration(objectType, [BO]);

                expect(ping).toHaveBeenCalledExactlyOnceWith(Ontology.Sweep.RetiredGenerations.Definition);
                expect(await readLive(objectType)).toEqual([BO]);

                const { rows } = await sql`
                    select generation, status, source_sequence from ontology_storage.generation
                    where resource_rid = ${objectType.rid} order by generation
                `.execute(main);

                expect(rows).toEqual([
                    {
                        generation:      1,
                        status:          'retired',
                        source_sequence: 1,
                    },
                    {
                        generation:      2,
                        status:          'live',
                        source_sequence: 1,
                    },
                ]);

                const tables = async () => {
                    const { rows } = await sql<{ tablename: string }>`
                        select tablename from pg_tables
                        where schemaname = 'objects' and tablename in (${first.table}, ${second.table})
                        order by tablename
                    `.execute(index);

                    return rows.map(row => row.tablename);
                };

                expect(await tables()).toEqual([first.table, second.table]);

                await storage.generations.sweepRetiredGenerations();

                expect(await tables()).toEqual([second.table]);
            }
            finally {
                ping.mockRestore();
            }
        });

        it('retries a locked generation on the next sweep without another promotion', async () => {
            const objectType = await createObjectType();
            const first      = await commitGeneration(objectType, [ADA]);

            await commitGeneration(objectType, [BO]);
            await commitGeneration(objectType, [ADA]);

            const generations = async () => {
                const { rows } = await sql<{ generation: number }>`
                    select generation::int from objects.search
                    where object_type_rid = ${objectType.rid} order by generation
                `.execute(index);

                return rows.map(row => row.generation);
            };

            await index.transaction().execute(async trx => {
                await sql`select * from ${sql.id('objects', first.table)}`.execute(trx);

                const result = await storage.generations.sweepRetiredGenerations();

                expect(result.failed).toBe(1);
            });

            expect(await generations()).toEqual([1, 3]);

            await storage.generations.sweepRetiredGenerations();

            expect(await generations()).toEqual([3]);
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

            const list    = storage.editQueue.list.bind(storage.editQueue);
            const catchUp = vi.spyOn(storage.editQueue, 'list');

            catchUp.mockImplementationOnce(async (...args) => {
                const edits = await list(...args);

                reading();
                await released;

                return edits;
            });

            const committing = commitGeneration(objectType, [ADA]);

            await inCatchUp;
            catchUp.mockRestore();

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
