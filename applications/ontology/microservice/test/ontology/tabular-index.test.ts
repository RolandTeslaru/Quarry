import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Foundations, type Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { TabularIndexDatabase } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.database';
import { TabularDB } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.db';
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

const newFamily = (): TableFamily => ({
    resourceRid: Foundations.Rid.create('ontology', 'object-type') as Ontology.ObjectType.Rid,
    branch:      Foundations.MAIN_BRANCH,
    prefix:      'ot',
});

const COLUMNS = { id: 'string', name: 'string', manager: 'string', age: 'integer' } as Record<Ontology.Property.ApiName, Ontology.Property.Type>;

const ID = 'id' as Ontology.Property.ApiName;

/**
 * Holocron's tabular index (postgres-ontology-index): migrated at boot; a generation's table made, loaded by its job's
 * login, prepared to go live, dropped. Which one is live is Holocron's, in the main database: generations.test.ts.
 */
describe('the tabular index', () => {

    let harness: OntologyHarness;
    let tabular: TabularIndexRepository;
    let owner: Kysely<unknown>;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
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

        const { rows } = await sql<{ name: string }>`select name from tabular_index.kysely_migration order by name`.execute(owner);
        const service = connect(process.env.HOLOCRON_TABULAR_INDEX_DATABASE_URL!);

        expect(rows.map((row) => row.name)).toEqual(['001_initial']);
        await expect(sql`select name from tabular_index.kysely_migration`.execute(service)).rejects.toThrow(/permission denied/);
        await service.destroy();
    });

    it('makes a generation a table with a column per property and the primary key; one left under that number is replaced', async () => {
        const family = newFamily();
        const tableName = await tabular.createGeneration(SYSTEM, family, 1, ID, COLUMNS);

        expect(tableName).toMatch(/^ot_[0-9a-f]{32}_g1$/);

        const { rows } = await sql<{ column_name: string; data_type: string }>`
            select column_name, data_type from information_schema.columns
            where table_schema = 'objects' and table_name = ${tableName} order by ordinal_position`.execute(owner);

        expect(rows).toEqual([
            { column_name: 'id', data_type: 'text' },
            { column_name: 'name', data_type: 'text' },
            { column_name: 'manager', data_type: 'text' },
            { column_name: 'age', data_type: 'integer' },
        ]);

        await sql`insert into ${sql.id('objects', tableName)} (id) values ('leftover')`.execute(owner);
        await tabular.createGeneration(SYSTEM, family, 1, ID, COLUMNS);

        const { rows: left } = await sql`select * from ${sql.id('objects', tableName)}`.execute(owner);

        expect(left).toEqual([]);
    });

    it("gives the generation's loader a login that can insert into its table only, and refuses a duplicate primary key", async () => {
        const family = newFamily();
        const tableName = await tabular.createGeneration(SYSTEM, family, 1, ID, COLUMNS);
        const connection = await tabular.createLoaderRole(SYSTEM, family, 1);
        const job = connectAsJob(connection);

        expect(connection).toMatchObject({ host: 'localhost', port: 5433, schema: 'objects', table: tableName });

        await sql`insert into ${sql.id('objects', tableName)} (id, name, age) values ('a', 'Ada', 36)`.execute(job);
        await expect(sql`insert into ${sql.id('objects', tableName)} (id, name) values ('a', 'Again')`.execute(job)).rejects.toThrow(/duplicate key/);
        await expect(sql`select * from ${sql.id('objects', tableName)}`.execute(job)).rejects.toThrow(/permission denied/);

        await job.destroy();
        await tabular.dropGeneration(SYSTEM, family, 1);
    });

    it('prepares a generation to go live: its link keys indexed, its loader dropped', async () => {
        const family = newFamily();
        const tableName = await tabular.createGeneration(SYSTEM, family, 1, ID, COLUMNS);

        await tabular.createLoaderRole(SYSTEM, family, 1);
        await tabular.prepareGeneration(SYSTEM, family, 1, ID, [], ['manager' as Ontology.Property.ApiName]);

        const { rows: indexes } = await sql<{ indexname: string }>`
            select indexname from pg_indexes where schemaname = 'objects' and tablename = ${tableName} order by indexname`.execute(owner);

        expect(indexes.map((index) => index.indexname)).toEqual([TabularDB.getLookupIndexName(tableName, 'manager' as Ontology.Property.ApiName), `${tableName}_pkey`]);
        expect(await roleExists(`load_${tableName}`)).toBe(false);
    });

    it('drops a generation and its login; dropping again is harmless, and the others stay', async () => {
        const family = newFamily();
        const kept = await tabular.createGeneration(SYSTEM, family, 1, ID, COLUMNS);
        const dropped = await tabular.createGeneration(SYSTEM, family, 2, ID, COLUMNS);
        const connection = await tabular.createLoaderRole(SYSTEM, family, 2);

        await tabular.dropGeneration(SYSTEM, family, 2);
        await tabular.dropGeneration(SYSTEM, family, 2);

        const tables = await getTables();

        expect(tables.has(dropped)).toBe(false);
        expect(tables.has(kept)).toBe(true);
        expect(await roleExists(connection.user)).toBe(false);
    });

    it("drops every generation of the family but the one kept, with their logins — and no other family's", async () => {
        const family = newFamily();
        const other = newFamily();

        const g1 = await tabular.createGeneration(SYSTEM, family, 1, ID, COLUMNS);
        const g2 = await tabular.createGeneration(SYSTEM, family, 2, ID, COLUMNS);
        const g3 = await tabular.createGeneration(SYSTEM, family, 3, ID, COLUMNS);
        const others = await tabular.createGeneration(SYSTEM, other, 1, ID, COLUMNS);
        const loader = await tabular.createLoaderRole(SYSTEM, family, 1);

        await tabular.dropOthers(SYSTEM, family, 2);

        const tables = await getTables();

        expect(tables.has(g1)).toBe(false);
        expect(tables.has(g3)).toBe(false);
        expect(tables.has(g2)).toBe(true);
        expect(tables.has(others)).toBe(true);
        expect(await roleExists(loader.user)).toBe(false);
    });
});
