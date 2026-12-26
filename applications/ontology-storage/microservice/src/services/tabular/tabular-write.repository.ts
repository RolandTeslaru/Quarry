import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql, type CreateTableBuilder, type Kysely, type RawBuilder } from 'kysely';
import type { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { TabularDatabase } from './tabular.database';
import { TabularDB } from './tabular.db';

const OBJECTS = TabularDB.OBJECTS_SCHEMA;

// A loader's login works this long: a load that takes longer has to ask again.
const LOADER_TTL_MS = 6 * 60 * 60 * 1000;

// How long ending a loader's session may take before its table is dropped anyway.
const TERMINATE_TIMEOUT_MS = 5_000;

const DROP_LOCK_TIMEOUT_MS = 1_000;


// The tabular connection has no Library tables for top-level resource liveness checks.
export type TableFamily = Pick<Ontology.Generation, 'resourceRid' | 'branch'>;

export type GenerationTable = Pick<Ontology.Generation, 'resourceRid' | 'branch' | 'generation'>;

export type JobConnection = Omit<Ontology.Generation.Open.Response, 'lease'>;

// One type's share of an action: its family, its live generation, the column holding its primary key, its edits.
export interface FamilyEdits {
    readonly family:           TableFamily;
    readonly generation:       number;
    readonly primaryKeyColumn: Ontology.Property.ApiName;
    readonly edits:            Ontology.Edit[];
}


@Injectable()
export class TabularWriteRepository extends Repository<TabularDB.Tables> {

    protected override readonly connectionName = TabularDatabase.connectionName;



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async createTable(
        principal:        Principal.Service,
        family:           TableFamily,
        generation:       number,
        primaryKeyColumn: Ontology.Property.ApiName,
        columns:          Record<Ontology.Property.ApiName, Ontology.Property.Type>,
    ): Promise<string> {

        const tableName = TabularDB.getTableName(family.resourceRid, generation);

        await this.dropTableAndLoginRole(principal, family, generation);

        let table: CreateTableBuilder<string, string> = this.trx.schema
            .withSchema(OBJECTS)
            .createTable(tableName);

        for (const [name, type] of Object.entries(columns))
            table = table.addColumn(name, TabularDB.COLUMN_TYPES[type]);

        await table
            .addPrimaryKeyConstraint(`${tableName}_pkey`, [primaryKeyColumn])
            .execute();

        return tableName;
    }



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async createLoaderRole(
        principal:  Principal.Service,
        family:     TableFamily,
        generation: number,
    ): Promise<JobConnection> {

        const tableName  = TabularDB.getTableName(family.resourceRid, generation);
        const role       = TabularDB.getLoaderRoleName(tableName);
        const password   = randomBytes(24).toString('hex');
        const validUntil = new Date(Date.now() + LOADER_TTL_MS).toISOString();

        await sql`
            create role ${sql.id(role)} login password ${sql.lit(password)}
            valid until ${sql.lit(validUntil)} in role holocron_job
        `.execute(this.trx);

        await sql`grant insert on ${sql.id(OBJECTS, tableName)} to ${sql.id(role)}`.execute(this.trx);

        return this.getDBConnection(role, password, tableName);
    }



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async refuseLoader(principal: Principal.Service, family: TableFamily, generation: number): Promise<void> {

        const tableName = TabularDB.getTableName(family.resourceRid, generation);
        const role      = TabularDB.getLoaderRoleName(tableName);

        if (await this.roleExists(role))
            await sql`alter role ${sql.id(role)} nologin`.execute(this.trx);
    }



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async dropTableAndLoginRole(
        principal:  Principal.Service,
        family:     TableFamily,
        generation: number,
    ): Promise<void> {

        const tableName = TabularDB.getTableName(family.resourceRid, generation);
        const role      = TabularDB.getLoaderRoleName(tableName);

        await sql`set local lock_timeout = ${sql.lit(DROP_LOCK_TIMEOUT_MS)}`.execute(this.trx);

        // End the loader's sessions so its transaction releases the table lock.
        await sql`
            select pg_terminate_backend(pid, ${TERMINATE_TIMEOUT_MS}) from pg_stat_activity where usename = ${role}
        `.execute(this.trx);

        await this.trx.schema.withSchema(OBJECTS).dropTable(tableName).ifExists().execute();

        await sql`
            delete from objects.search
            where object_type_rid = ${family.resourceRid} and generation = ${generation}
        `.execute(this.trx);

        await sql`drop role if exists ${sql.id(role)}`.execute(this.trx);
    }



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async prepareTable(
        principal:     Principal.Service,
        family:        TableFamily,
        generation:    number,
        objectType:    Pick<Ontology.ObjectType, 'primaryKey' | 'titleProperty' | 'properties'>,
        catchUpEdits:  Ontology.Edit[],
        lookupColumns: Ontology.Property.ApiName[],
    ): Promise<void> {

        const tableName = TabularDB.getTableName(family.resourceRid, generation);

        await this.applyEditsTo(tableName, objectType.primaryKey, catchUpEdits);
        await this.createPgLookupIndexes(tableName, lookupColumns);
        await this.createTitleIndex(tableName, objectType);

        await sql`analyze ${sql.id(OBJECTS, tableName)}`.execute(this.trx);

        await this.dropLoaderRole(tableName);
    }



    // One action's edits on each of its types' live generations, in one transaction: a read sees the whole action or
    // none of it. In order: a create replaces the object, a modify sets the properties it names, a delete removes it.
    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async applyEdits(principal: Principal.Service, families: FamilyEdits[]): Promise<void> {

        for (const { family, generation, primaryKeyColumn, edits } of families) {
            const tableName = TabularDB.getTableName(family.resourceRid, generation);

            await this.applyEditsTo(tableName, primaryKeyColumn, edits);
        }
    }



    // Outside any transaction: Postgres builds and drops an index CONCURRENTLY only there, and then neither blocks the
    // table's readers or writers. An index a failed build left invalid is built again.
    public async syncLookupIndexes(
        principal:  Principal.Service,
        family:     TableFamily,
        generation: number,
        columns:    Ontology.Property.ApiName[],
    ): Promise<void> {

        const tableName = TabularDB.getTableName(family.resourceRid, generation);

        await TabularDatabase.outsideTransaction(async db => {

            const existing = await this.getLookupIndexes(db, tableName);
            const wanted   = new Set<string>();

            for (const column of columns) {
                const name = TabularDB.getLookupIndexName(tableName, column);

                wanted.add(name);

                if (existing[name] === true)
                    continue;

                if (existing[name] === false)
                    await sql`drop index concurrently if exists ${sql.id(OBJECTS, name)}`.execute(db);

                await sql`create index concurrently ${sql.id(name)} on ${sql.id(OBJECTS, tableName)} (${sql.id(column)})`.execute(db);
            }

            for (const name of Object.keys(existing))
                if (!wanted.has(name))
                    await sql`drop index concurrently if exists ${sql.id(OBJECTS, name)}`.execute(db);
        });
    }



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async listOlder(
        principal: Principal.Service,
        live:      Iterable<GenerationTable>,
    ): Promise<GenerationTable[]> {

        const byPrefix = new Map<string, GenerationTable>();

        for (const current of live)
            byPrefix.set(TabularDB.getTablePrefix(current.resourceRid), current);

        const { rows } = await sql<{ tablename: string }>`
            select tablename from pg_tables where schemaname = ${OBJECTS}
        `.execute(this.trx);

        const older: GenerationTable[] = [];

        for (const { tablename } of rows) {
            const match = /^(.*_g)([0-9]+)$/.exec(tablename);

            if (!match)
                continue;

            const current    = byPrefix.get(match[1]);
            const generation = Number(match[2]);

            if (current && generation < current.generation)
                older.push({
                    resourceRid: current.resourceRid,
                    branch:      current.branch,
                    generation,
                });
        }

        return older;
    }



    private async applyEditsTo(
        tableName:        string,
        primaryKeyColumn: Ontology.Property.ApiName,
        edits:            Ontology.Edit[],
    ): Promise<void> {

        const table = sql.id(OBJECTS, tableName);
        const key   = sql.id(primaryKeyColumn);

        for (const edit of edits) {
            if (edit.kind !== 'modify')
                await sql`delete from ${table} where ${key} = ${edit.primaryKey}`.execute(this.trx);

            if (edit.kind === 'create')
                await this.insertObject(table, edit.properties);

            if (edit.kind === 'modify')
                await this.updateObject(table, key, edit);
        }
    }



    private async insertObject(table: RawBuilder<unknown>, properties: Ontology.Edit['properties']): Promise<void> {

        const columns = Object.keys(properties).map(column => sql.id(column));
        const values  = Object.values(properties);

        await sql`insert into ${table} (${sql.join(columns)}) values (${sql.join(values)})`.execute(this.trx);
    }



    // A modify that names no properties changes nothing.
    private async updateObject(table: RawBuilder<unknown>, key: RawBuilder<unknown>, edit: Ontology.Edit): Promise<void> {

        const assignments = Object.entries(edit.properties).map(([column, value]) => sql`${sql.id(column)} = ${value}`);

        if (assignments.length === 0)
            return;

        await sql`update ${table} set ${sql.join(assignments)} where ${key} = ${edit.primaryKey}`.execute(this.trx);
    }



    // Where a job's container reaches the server, which isn't where this service does.
    private getDBConnection(user: string, password: string, table: string): JobConnection {

        const jobHost      = requireEnv('HOLOCRON_TABULAR_INDEX_JOB_HOST');
        const databaseUrl  = requireEnv('HOLOCRON_TABULAR_INDEX_DATABASE_URL');
        const [host, port] = jobHost.split(':');

        return {
            host,
            port:     Number(port),
            database: new URL(databaseUrl).pathname.slice(1),
            user,
            password,
            schema:   OBJECTS,
            table,
        };
    }



    // Postgres indexes on the link keys, built after the load: cheaper than keeping them up while the rows pour in.
    private async createPgLookupIndexes(tableName: string, columns: Ontology.Property.ApiName[]): Promise<void> {

        for (const column of columns)
            await this.trx.schema
                .withSchema(OBJECTS)
                .createIndex(TabularDB.getLookupIndexName(tableName, column))
                .on(tableName)
                .column(column)
                .execute();
    }



    // What lists a type's objects by title without reading them all.
    private async createTitleIndex(
        tableName:  string,
        objectType: Pick<Ontology.ObjectType, 'primaryKey' | 'titleProperty' | 'properties'>,
    ): Promise<void> {

        const { primaryKey, titleProperty, properties } = objectType;

        // How a date reads as text depends on the session, so Postgres won't index it.
        if (['date', 'timestamp'].includes(properties[titleProperty].type))
            return;

        const name = TabularDB.getTitleIndexName(tableName, titleProperty);

        await sql`
            create index ${sql.id(name)} on ${sql.id(OBJECTS, tableName)}
                (${TabularDB.getTitleOrder(objectType)}, (${sql.id(primaryKey)}::text))
        `.execute(this.trx);
    }



    // The table's lookup indexes by name, and whether each is valid: one whose concurrent build failed isn't.
    private async getLookupIndexes(db: Kysely<unknown>, tableName: string): Promise<Record<string, boolean>> {

        const { rows } = await sql<{ name: string; valid: boolean }>`
            select c.relname as name, i.indisvalid as valid
            from pg_index i
            join pg_class c on c.oid = i.indexrelid
            join pg_class t on t.oid = i.indrelid
            join pg_namespace n on n.oid = t.relnamespace
            where n.nspname = ${OBJECTS} and t.relname = ${tableName} and starts_with(c.relname, ${`${tableName}_k`})
        `.execute(db);

        const indexes: Record<string, boolean> = {};

        for (const { name, valid } of rows)
            indexes[name] = valid;

        return indexes;
    }



    // Its one grant goes first: a role can't be dropped while it holds a grant on a table that still stands.
    private async dropLoaderRole(tableName: string): Promise<void> {

        const role = TabularDB.getLoaderRoleName(tableName);

        await sql`revoke insert on ${sql.id(OBJECTS, tableName)} from ${sql.id(role)}`.execute(this.trx);
        await sql`drop role ${sql.id(role)}`.execute(this.trx);
    }



    private async roleExists(role: string): Promise<boolean> {

        const { rows } = await sql<{ exists: boolean }>`
            select exists (select 1 from pg_roles where rolname = ${role}) as exists
        `.execute(this.trx);

        return rows[0].exists;
    }
}
