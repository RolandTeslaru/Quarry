import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset, Forge, Foundations, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { HolocronService } from '@quarry/ontology-microservice/services/holocron/holocron.service';
import { TabularIndexDatabase } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.database';
import type { JobConnection, TableFamily } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.repository';
import { TabularIndexRepository } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.repository';
import { OntologyHarness } from '../support/ontology-fixtures';

const SYSTEM = Principal.SELF('tabular index test');

const connect = (url: string) => new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: url, max: 1 }) }) });

// The job's login, tried from here: at the index server's address this process uses, not the one a job's container is given.
const connectAsJob = (job: JobConnection) => {
    const server = new URL(process.env.HOLOCRON_TABULAR_INDEX_DATABASE_URL!);

    return new Kysely<unknown>({
        dialect: new PostgresDialect({
            pool: new Pool({
                host:     server.hostname,
                port:     Number(server.port),
                database: job.database,
                user:     job.user,
                password: job.password,
                max:      1,
            }),
        }),
    });
};

const newResource = (): TableFamily => ({
    resourceRid: Foundations.Rid.create('ontology', 'object-type') as Ontology.ObjectType.Rid,
    branch:      Foundations.MAIN_BRANCH,
    prefix:      'ot',
});

const newJobRid = () => Foundations.Rid.create('forge', 'job') as Forge.Job.Rid;

const COLUMNS = { id: 'string', name: 'string', manager: 'string', age: 'integer' } as Record<Ontology.Property.ApiName, Ontology.Property.Type>;

const ID = 'id' as Ontology.Property.ApiName;

// No edits made while a generation was built.
const NO_CATCH_UP = async (): Promise<Ontology.Edit[]> => [];

/** Holocron's tabular index (postgres-ontology-index): migrated at boot; generations opened, loaded by a job's role, committed or aborted. */
describe('the tabular index', () => {

    let harness: OntologyHarness;
    let holocron: HolocronService;
    let tabular: TabularIndexRepository;
    let owner: Kysely<unknown>;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        holocron = harness.get(HolocronService);
        tabular = harness.get(TabularIndexRepository);
        owner = connect(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!);
    });

    afterAll(async () => {
        await owner.destroy();
        await harness.stop();
    });

    const getTables = async () => {
        const { rows } = await sql<{ tablename: string }>`select tablename from pg_tables where schemaname = 'objects'`.execute(owner);
        const tables = new Set<string>();

        for (const row of rows)
            tables.add(row.tablename);

        return tables;
    };

    const roleExists = async (role: string) => {
        const { rows } = await sql<{ exists: boolean }>`select exists (select 1 from pg_roles where rolname = ${role}) as exists`.execute(owner);

        return rows[0].exists;
    };

    it("is migrated at boot, and migrating again changes nothing — its history the owner's, not the service's", async () => {
        await TabularIndexDatabase.migrate();

        const { rows } = await sql<{ name: string }>`select name from bookkeeping.kysely_migration order by name`.execute(owner);
        const service = connect(process.env.HOLOCRON_TABULAR_INDEX_DATABASE_URL!);

        expect(rows.map((row) => row.name)).toEqual(['001_initial']);
        await expect(sql`select name from bookkeeping.kysely_migration`.execute(service)).rejects.toThrow(/permission denied/);
        await service.destroy();
    });

    it('opens a generation as a table with a column per property and the primary key; a second open conflicts', async () => {
        const resource = newResource();
        const open = await tabular.openGeneration(SYSTEM, resource, ID, COLUMNS);

        expect(open.generation).toBe(1);
        expect((await getTables()).has(open.tableName)).toBe(true);

        const { rows } = await sql<{ column_name: string; data_type: string }>`
            select column_name, data_type from information_schema.columns
            where table_schema = 'objects' and table_name = ${open.tableName} order by ordinal_position`.execute(owner);

        expect(rows).toEqual([
            { column_name: 'id', data_type: 'text' },
            { column_name: 'name', data_type: 'text' },
            { column_name: 'manager', data_type: 'text' },
            { column_name: 'age', data_type: 'integer' },
        ]);

        await expect(tabular.openGeneration(SYSTEM, resource, ID, COLUMNS)).rejects.toThrow(/Already exists/);
        expect(await tabular.getLiveGeneration(SYSTEM, resource)).toBeNull();
    });

    it("gives the open generation's loader a login that can insert into its table only, and refuses a duplicate primary key", async () => {
        const resource = newResource();
        const open = await tabular.openGeneration(SYSTEM, resource, ID, COLUMNS);
        const connection = await tabular.createLoaderRole(SYSTEM, resource);
        const job = connectAsJob(connection);

        expect(connection).toMatchObject({ host: 'localhost', port: 5433, schema: 'objects', table: open.tableName });

        await sql`insert into ${sql.id('objects', open.tableName)} (id, name, age) values ('a', 'Ada', 36)`.execute(job);
        await expect(sql`insert into ${sql.id('objects', open.tableName)} (id, name) values ('a', 'Again')`.execute(job)).rejects.toThrow(/duplicate key/);
        await expect(sql`select * from ${sql.id('objects', open.tableName)}`.execute(job)).rejects.toThrow(/permission denied/);
        await expect(sql`select * from bookkeeping.index`.execute(job)).rejects.toThrow(/permission denied/);

        await job.destroy();
        await tabular.abortGeneration(SYSTEM, resource);
    });

    it('commits: the pointer moves, the link keys are indexed, the role is dropped — and the next commit drops the old generation', async () => {
        const resource = newResource();
        const dataset = Foundations.Rid.create('catalog', 'dataset') as Dataset.Rid;

        const first = newJobRid();
        const v1 = await tabular.openGeneration(SYSTEM, resource, ID, COLUMNS);
        await tabular.createLoaderRole(SYSTEM, resource);
        await tabular.commitGeneration(SYSTEM, resource, first, { datasetRid: dataset, sequence: 3 as Dataset.Sequence }, ['manager' as Ontology.Property.ApiName], ID, NO_CATCH_UP);

        expect(await tabular.getLiveGeneration(SYSTEM, resource)).toMatchObject(v1);
        expect(await roleExists(`load_${v1.tableName}`)).toBe(false);

        const { rows: indexes } = await sql<{ indexname: string }>`
            select indexname from pg_indexes where schemaname = 'objects' and tablename = ${v1.tableName} order by indexname`.execute(owner);

        expect(indexes.map((index) => index.indexname)).toEqual([`${v1.tableName}_i0`, `${v1.tableName}_pkey`]);

        const second = newJobRid();
        const v2 = await tabular.openGeneration(SYSTEM, resource, ID, COLUMNS);
        await tabular.createLoaderRole(SYSTEM, resource);

        expect(v2.generation).toBe(2);
        expect(await tabular.getLiveGeneration(SYSTEM, resource)).toMatchObject(v1);

        await tabular.commitGeneration(SYSTEM, resource, second, { datasetRid: dataset, sequence: 4 as Dataset.Sequence }, [], ID, NO_CATCH_UP);

        const tables = await getTables();
        const { rows: pointer } = await sql<{ source_dataset_rid: string; source_sequence: number; job_rid: string }>`
            select source_dataset_rid, source_sequence, job_rid from bookkeeping.index where resource_rid = ${resource.resourceRid}`.execute(owner);

        expect(await tabular.getLiveGeneration(SYSTEM, resource)).toEqual({ ...v2, jobRid: second });
        expect(tables.has(v1.tableName)).toBe(false);
        expect(tables.has(v2.tableName)).toBe(true);
        expect(pointer).toEqual([{ source_dataset_rid: dataset, source_sequence: 4, job_rid: second }]);
    });

    it('aborts: the open generation and the role are dropped, the live generation stays, and aborting again is harmless', async () => {
        const resource = newResource();
        const dataset = Foundations.Rid.create('catalog', 'dataset') as Dataset.Rid;
        const jobRid = newJobRid();
        const v1 = await tabular.openGeneration(SYSTEM, resource, ID, COLUMNS);
        await tabular.createLoaderRole(SYSTEM, resource);
        await tabular.commitGeneration(SYSTEM, resource, jobRid, { datasetRid: dataset, sequence: 1 as Dataset.Sequence }, [], ID, NO_CATCH_UP);

        const v2 = await tabular.openGeneration(SYSTEM, resource, ID, COLUMNS);
        const connection = await tabular.createLoaderRole(SYSTEM, resource);

        await tabular.abortGeneration(SYSTEM, resource);
        await tabular.abortGeneration(SYSTEM, resource);

        const tables = await getTables();

        expect(tables.has(v2.tableName)).toBe(false);
        expect(tables.has(v1.tableName)).toBe(true);
        expect(await roleExists(connection.user)).toBe(false);
        expect(await tabular.getLiveGeneration(SYSTEM, resource)).toMatchObject(v1);
    });
});
