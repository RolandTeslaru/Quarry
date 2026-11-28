import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Dataset, type Forge, Foundations, type Holocron, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import type { TableFamily } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.repository';
import { TabularIndexRepository } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.repository';
import { OntologyHarness } from '../support/ontology-fixtures';

const SYSTEM = Principal.SELF('generations test');

const ID = 'id' as Ontology.Property.ApiName;

const COLUMNS = { id: 'string', name: 'string', status: 'string', age: 'integer' } as Record<Ontology.Property.ApiName, Ontology.Property.Type>;

type Row = { id: string; name: string | null; status: string | null; age: number | null };

type Source = Holocron.API.Generation.Commit.Request['source'];

const connect = (url: string) => new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: url, max: 1 }) }) });

const newFamily = (): TableFamily => ({
    resourceRid: Foundations.Rid.create('ontology', 'object-type') as Ontology.ObjectType.Rid,
    branch:      Foundations.MAIN_BRANCH,
    prefix:      'ot',
});

const newSource = (): Source => ({
    datasetRid: Foundations.Rid.create('catalog', 'dataset') as Dataset.Rid,
    sequence:   1 as Dataset.Sequence,
});

const newJobRid = () => Foundations.Rid.create('forge', 'job') as Forge.Job.Rid;

let lastSequence = 0;

// One edit of the family's object type, next in its queue.
const newEdit = (family: TableFamily, kind: Ontology.Edit['kind'], primaryKey: string, properties: Record<string, unknown> = {}): Ontology.Edit => ({
    rid:           Ontology.Edit.createRid(),
    sequence:      ++lastSequence as Ontology.Edit['sequence'],
    actionTypeRid: Foundations.Rid.create('ontology', 'action-type') as Ontology.Edit['actionTypeRid'],
    objectTypeRid: family.resourceRid as Ontology.ObjectType.Rid,
    primaryKey:    primaryKey as Ontology.Edit['primaryKey'],
    kind,
    properties:    properties as Ontology.Edit['properties'],
    createdBy:     Foundations.Rid.create('identity', 'user') as Ontology.Edit['createdBy'],
    createdAt:     new Date(),
});

const NO_CATCH_UP = async (): Promise<Ontology.Edit[]> => [];

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));


// A type's generations and the edits applied to them: an action's at once on the live one, and the catch-up edits on a
// new one before it goes live, under the family's lock.
describe('generations and their edits', () => {

    let harness: OntologyHarness;
    let tabular: TabularIndexRepository;
    let owner:   Kysely<unknown>;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        tabular = harness.get(TabularIndexRepository);
        owner   = connect(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!);
    });

    afterAll(async () => {
        await owner.destroy();
        await harness.stop();
    });

    // The next generation opened, loaded with these rows the way a job inserts them, and committed.
    const commitGeneration = async (family: TableFamily, rows: Row[], getCatchUpEdits = NO_CATCH_UP) => {
        const open = await tabular.openGeneration(SYSTEM, family, ID, COLUMNS);

        await tabular.createLoaderRole(SYSTEM, family);

        for (const { id, name, status, age } of rows)
            await sql`insert into ${sql.id('objects', open.tableName)} (id, name, status, age) values (${id}, ${name}, ${status}, ${age})`.execute(owner);

        await tabular.commitGeneration(SYSTEM, family, newJobRid(), newSource(), [], ID, getCatchUpEdits);

        return open;
    };

    const readLive = async (family: TableFamily): Promise<Row[]> => {
        const live = await tabular.getLiveGeneration(SYSTEM, family);

        if (!live)
            throw new Error('no live generation');

        const { rows } = await sql<Row>`select id, name, status, age from ${sql.id('objects', live.tableName)} order by id`.execute(owner);

        return rows;
    };

    // One type's edits, applied as an action's: the family's alone.
    const applyEdits = (family: TableFamily, edits: Ontology.Edit[]) =>
        tabular.applyEdits(SYSTEM, [{ family, primaryKeyColumn: ID, edits }]);

    const ADA: Row = { id: 'a', name: 'Ada', status: 'ACTIVE', age: 36 };
    const BO:  Row = { id: 'b', name: 'Bo',  status: 'ACTIVE', age: 40 };



    describe('committing a generation', () => {

        it('applies the catch-up edits before it goes live: a modify, a delete and a create', async () => {
            const family = newFamily();

            await commitGeneration(family, [ADA, BO], async () => [
                newEdit(family, 'modify', 'a', { status: 'INACTIVE' }),
                newEdit(family, 'delete', 'b'),
                newEdit(family, 'create', 'c', { id: 'c', name: 'Cy', status: 'ACTIVE' }),
            ]);

            expect(await readLive(family)).toEqual([
                { id: 'a', name: 'Ada', status: 'INACTIVE', age: 36 },
                { id: 'c', name: 'Cy',  status: 'ACTIVE',   age: null },
            ]);
        });

        it('records the dataset version it was loaded from, as a generation number and table name', async () => {
            const family = newFamily();
            const open   = await commitGeneration(family, [ADA]);

            const { rows } = await sql<{ generation: number; table_name: string; source_sequence: number }>`
                select generation, table_name, source_sequence from bookkeeping.index
                where resource_rid = ${family.resourceRid}`.execute(owner);

            expect(open.tableName).toMatch(/^ot_[0-9a-f]{32}_g1$/);
            expect(rows).toEqual([{ generation: 1, table_name: open.tableName, source_sequence: 1 }]);
        });
    });



    describe("applying an action's edits to the live generation", () => {

        it('a modify sets only the properties it names', async () => {
            const family = newFamily();

            await commitGeneration(family, [ADA]);
            await applyEdits(family, [newEdit(family, 'modify', 'a', { status: 'SUSPENDED' })]);

            expect(await readLive(family)).toEqual([{ id: 'a', name: 'Ada', status: 'SUSPENDED', age: 36 }]);
        });

        it('a create replaces the object whole: a property it leaves out is emptied', async () => {
            const family = newFamily();

            await commitGeneration(family, [ADA]);
            await applyEdits(family, [newEdit(family, 'create', 'a', { id: 'a', name: 'Ada II' })]);

            expect(await readLive(family)).toEqual([{ id: 'a', name: 'Ada II', status: null, age: null }]);
        });

        it('a delete removes the object, and a modify of one not there creates nothing', async () => {
            const family = newFamily();

            await commitGeneration(family, [ADA, BO]);
            await applyEdits(family, [
                newEdit(family, 'delete', 'b'),
                newEdit(family, 'modify', 'z', { status: 'GHOST' }),
            ]);

            expect(await readLive(family)).toEqual([ADA]);
        });

        it('applies its edits in order: a create, then a modify of the same object', async () => {
            const family = newFamily();

            await commitGeneration(family, []);
            await applyEdits(family, [
                newEdit(family, 'create', 'c', { id: 'c', name: 'Cy', status: 'ACTIVE' }),
                newEdit(family, 'modify', 'c', { age: 7 }),
            ]);

            expect(await readLive(family)).toEqual([{ id: 'c', name: 'Cy', status: 'ACTIVE', age: 7 }]);
        });

        it('on a type never indexed, applies nothing and throws nothing: its first build takes the edits in', async () => {
            const family = newFamily();

            await applyEdits(family, [newEdit(family, 'create', 'a', { id: 'a' })]);

            expect(await tabular.getLiveGeneration(SYSTEM, family)).toBeNull();
        });
    });



    describe("the family's lock", () => {

        it("holds an action's apply during a commit, which then lands on the new generation", async () => {
            const family = newFamily();

            await commitGeneration(family, [ADA]);

            // The commit's catch-up read runs once it holds the lock: it says so, then waits for the test.
            let reading!: () => void;
            let release!: () => void;

            const inCatchUp = new Promise<void>(resolve => reading = resolve);
            const released  = new Promise<void>(resolve => release = resolve);

            const committing = commitGeneration(family, [ADA], async () => {
                reading();
                await released;

                return [];
            });

            await inCatchUp;

            let applied = false;

            const applying = applyEdits(family, [newEdit(family, 'modify', 'a', { status: 'LOCKED' })])
                .then(() => { applied = true; });

            await sleep(300);
            expect(applied).toBe(false);

            release();
            await committing;
            await applying;

            const live = await tabular.getLiveGeneration(SYSTEM, family);

            expect(live?.generation).toBe(2);
            expect(await readLive(family)).toEqual([{ ...ADA, status: 'LOCKED' }]);
        });
    });
});
