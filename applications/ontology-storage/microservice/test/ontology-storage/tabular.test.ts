import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ClsModule } from 'nestjs-cls';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Foundations, type Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { executeAsGenerationJob } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { InfraModule } from '@quarry/platform-kernel/infra/infra.module';
import { TabularDatabase } from '../../src/services/tabular/tabular.database';
import { TabularDB } from '../../src/services/tabular/tabular.db';
import type { JobConnection, TableFamily } from '../../src/services/tabular/tabular-write.repository';
import { TabularWriteRepository } from '../../src/services/tabular/tabular-write.repository';
import { TabularService } from '../../src/services/tabular/tabular.service';
import { OntologyStorageModule } from '../../src';

@Module({ imports: [ClsModule.forRoot(), InfraModule, OntologyStorageModule] })
class StorageTestModule {}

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
    resourceRid: Foundations.Rid.create('ontology', 'object-type'),
    branch:      Foundations.MAIN_BRANCH,
});

const COLUMNS = { id: 'string', name: 'string', manager: 'string', age: 'integer' } as Record<Ontology.Property.ApiName, Ontology.Property.Type>;

const ID = 'id' as Ontology.Property.ApiName;

const OBJECT_TYPE = {
    primaryKey:    ID,
    titleProperty: 'name' as Ontology.Property.ApiName,
    properties:    Object.fromEntries(
        Object.entries(COLUMNS).map(([name, type]) => [name, { type }]),
    ) as Ontology.ObjectType['properties'],
};

describe('the tabular index', () => {

    let app:     INestApplicationContext;
    let tabular: TabularWriteRepository;
    let owner:   Kysely<unknown>;

    beforeAll(async () => {
        app     = await NestFactory.createApplicationContext(StorageTestModule, { logger: false });
        tabular = app.get(TabularWriteRepository);
        owner   = connect(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!);
    });

    afterAll(async () => {
        await owner.destroy();
        await app.close();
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
        await TabularDatabase.migrate();

        const { rows } = await sql<{ name: string }>`select name from tabular_index.kysely_migration order by name`.execute(owner);
        const service = connect(process.env.HOLOCRON_TABULAR_INDEX_DATABASE_URL!);

        expect(rows.map((row) => row.name)).toEqual([
            '001_initial',
            '002_wayfinder',
            '003_shared_search',
            '004_generation_search',
        ]);
        await expect(sql`select name from tabular_index.kysely_migration`.execute(service)).rejects.toThrow(/permission denied/);
        await service.destroy();
    });

    it('makes a generation a table with a column per property and the primary key; one left under that number is replaced', async () => {
        const family = newFamily();
        const tableName = await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);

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
        await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);

        const { rows: left } = await sql`select * from ${sql.id('objects', tableName)}`.execute(owner);

        expect(left).toEqual([]);
    });

    it("gives the generation's loader a login that can insert into its table only, and refuses a duplicate primary key", async () => {
        const family = newFamily();
        const tableName = await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);
        const connection = await tabular.createLoaderRole(SYSTEM, family, 1);
        const job = connectAsJob(connection);

        expect(connection).toMatchObject({ host: 'localhost', port: 5433, schema: 'objects', table: tableName });

        await sql`insert into ${sql.id('objects', tableName)} (id, name, age) values ('a', 'Ada', 36)`.execute(job);
        await expect(sql`insert into ${sql.id('objects', tableName)} (id, name) values ('a', 'Again')`.execute(job)).rejects.toThrow(/duplicate key/);
        await expect(sql`select * from ${sql.id('objects', tableName)}`.execute(job)).rejects.toThrow(/permission denied/);

        await job.destroy();
        await tabular.dropTableAndLoginRole(SYSTEM, family, 1);
    });

    it('prepares a generation to go live: its link keys and titles indexed, its loader dropped', async () => {
        const family = newFamily();
        const tableName = await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);

        await tabular.createLoaderRole(SYSTEM, family, 1);
        await tabular.prepareTable(SYSTEM, family, 1, OBJECT_TYPE, [], ['manager' as Ontology.Property.ApiName]);

        const { rows: indexes } = await sql<{ indexname: string }>`
            select indexname from pg_indexes where schemaname = 'objects' and tablename = ${tableName} order by indexname`.execute(owner);

        expect(indexes.map((index) => index.indexname)).toEqual([TabularDB.getLookupIndexName(tableName, 'manager' as Ontology.Property.ApiName), `${tableName}_pkey`, TabularDB.getTitleIndexName(tableName, OBJECT_TYPE.titleProperty)]);
        expect(await roleExists(`load_${tableName}`)).toBe(false);
    });

    it('projects bulk rows, follows edits transactionally and isolates generations sharing a key', async () => {
        const family = newFamily();
        const first  = await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);
        const second = await tabular.createTable(SYSTEM, family, 2, ID, COLUMNS);

        await sql`insert into ${sql.id('objects', first)} (id, name, age) values ('a', 'Ada', 36)`.execute(owner);
        await sql`insert into ${sql.id('objects', second)} (id, name) values ('a', 'Grace')`.execute(owner);

        const firstJob  = await tabular.createLoaderRole(SYSTEM, family, 1);
        const secondJob = await tabular.createLoaderRole(SYSTEM, family, 2);

        await executeAsGenerationJob(firstJob, 'select objects.populate_generation_search()');
        await executeAsGenerationJob(secondJob, 'select objects.populate_generation_search()');

        const read = async () => {
            const { rows } = await sql`
                select generation::int, primary_key, search_text
                from objects.search where object_type_rid = ${family.resourceRid}
                order by generation, primary_key
            `.execute(owner);

            return rows;
        };

        expect(await read()).toEqual([
            {
                generation:  1,
                primary_key: 'a',
                search_text: 'a  Ada',
            },
            {
                generation:  2,
                primary_key: 'a',
                search_text: 'a  Grace',
            },
        ]);

        await sql`update ${sql.id('objects', first)} set name = 'Lovelace' where id = 'a'`.execute(owner);
        expect(await read()).toContainEqual({
            generation:  1,
            primary_key: 'a',
            search_text: 'a  Lovelace',
        });

        await sql`insert into ${sql.id('objects', first)} (id, name) values ('b', 'Alan')`.execute(owner);
        await sql`delete from ${sql.id('objects', first)} where id = 'a'`.execute(owner);

        await tabular.dropTableAndLoginRole(SYSTEM, family, 2);

        expect(await read()).toEqual([{
            generation:  1,
            primary_key: 'b',
            search_text: 'b  Alan',
        }]);

        await app.get(TabularService).dropOlderTables(SYSTEM, [{
            ...family,
            generation: 3,
        }], []);

        expect(await read()).toEqual([]);
    });

    it('drops a generation and its login; dropping again is harmless, and the others stay', async () => {
        const family = newFamily();
        const kept = await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);
        const dropped = await tabular.createTable(SYSTEM, family, 2, ID, COLUMNS);
        const connection = await tabular.createLoaderRole(SYSTEM, family, 2);

        await tabular.dropTableAndLoginRole(SYSTEM, family, 2);
        await tabular.dropTableAndLoginRole(SYSTEM, family, 2);

        const tables = await getTables();

        expect(tables.has(dropped)).toBe(false);
        expect(tables.has(kept)).toBe(true);
        expect(await roleExists(connection.user)).toBe(false);
    });

    it('retires older tables and their logins without dropping a newer load or another family', async () => {
        const family = newFamily();
        const other = newFamily();

        const g1 = await tabular.createTable(SYSTEM, family, 1, ID, COLUMNS);
        const g2 = await tabular.createTable(SYSTEM, family, 2, ID, COLUMNS);
        const g3 = await tabular.createTable(SYSTEM, family, 3, ID, COLUMNS);
        const others = await tabular.createTable(SYSTEM, other, 1, ID, COLUMNS);
        const loader = await tabular.createLoaderRole(SYSTEM, family, 1);

        const result = await app.get(TabularService).dropOlderTables(SYSTEM, [{
            ...family,
            generation: 2,
        }], []);

        expect(result).toEqual({
            dropped: 1,
            failed:  0,
        });

        const tables = await getTables();

        expect(tables.has(g1)).toBe(false);
        expect(tables.has(g3)).toBe(true);
        expect(tables.has(g2)).toBe(true);
        expect(tables.has(others)).toBe(true);
        expect(await roleExists(loader.user)).toBe(false);
    });
});
