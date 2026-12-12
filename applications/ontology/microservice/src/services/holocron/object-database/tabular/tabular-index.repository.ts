import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql, type CreateTableBuilder, type Kysely, type RawBuilder } from 'kysely';
import type { Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { TabularIndexDatabase } from './tabular-index.database';
import { TabularDB } from './tabular-index.db';

const OBJECTS = TabularDB.OBJECTS_SCHEMA;

// A loader's login works this long: a load that takes longer has to ask again.
const LOADER_TTL_MS = 6 * 60 * 60 * 1000;

// How long ending a loader's session may take before its table is dropped anyway.
const TERMINATE_TIMEOUT_MS = 5_000;


// One type's tables on one branch: every generation of them, `ot_<uuid>_g<n>`. One object, not loose arguments:
// @Repository.Operation checks top-level resource RIDs for liveness against library.resource, which lives on the main
// server, not this one.
export interface TableFamily {
    readonly resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid;
    readonly branch:      Foundations.Branch;
    readonly prefix:      TabularDB.TablePrefix;
}

export type JobConnection = Omit<Holocron.Generation.Open.Response, 'lease'>;

// One type's share of an action: its family, its live generation, the column holding its primary key, its edits.
export interface FamilyEdits {
    readonly family:           TableFamily;
    readonly generation:       number;
    readonly primaryKeyColumn: Ontology.Property.ApiName;
    readonly edits:            Ontology.Edit[];
}


// Holocron's tabular index: each indexed type's generations, one table each in `objects`. It holds the tables and
// nothing else: which generation is live or open is Holocron's (holocron.generation, in the main database), and so is
// the family lock that keeps these calls from crossing, taken there first (GenerationRepository.withLock).
//
//   createGeneration   generation n's empty table, a column per property, keyed by the primary key. A table already
//                      there under that number was never recorded: dropped first.
//   createLoaderRole   a login that may only INSERT into it, for the job loading it.
//   refuseLoader       a generation's login refused from now on: the first step of cutting a load off.
//   dropGeneration     its loader's sessions ended, then its table and its login dropped.
//   prepareGeneration  before it goes live: the catch-up edits applied, its lookup indexes built, analyzed, its
//                      loader's login dropped.
//   applyEdits         an action's edits on its types' live generations, in one transaction.
//   syncLookupIndexes  a live generation's lookup indexes made the keys its link types hold now, built beside its reads
//                      and writes: when a link type changes.
//   dropOthers         every generation of the family but one, after a commit: the old live one, and leftovers.
@Injectable()
export class TabularIndexRepository extends Repository<TabularDB.Tables> {

    protected override readonly connectionName = TabularIndexDatabase.connectionName;



    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async createGeneration(
        principal:        Principal.Service,
        family:           TableFamily,
        generation:       number,
        primaryKeyColumn: Ontology.Property.ApiName,
        columns:          Record<Ontology.Property.ApiName, Ontology.Property.Type>,
    ): Promise<string> {

        const tableName = TabularDB.getTableName(family.prefix, family.resourceRid, generation);

        await this.dropTableAndLogin(tableName);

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



    // A login that may only INSERT into the generation's table, until it expires.
    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async createLoaderRole(principal: Principal.Service, family: TableFamily, generation: number): Promise<JobConnection> {

        const tableName  = TabularDB.getTableName(family.prefix, family.resourceRid, generation);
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



    // Committed before its sessions are ended (dropGeneration): a loader that reconnects in between is refused.
    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async refuseLoader(principal: Principal.Service, family: TableFamily, generation: number): Promise<void> {

        const tableName = TabularDB.getTableName(family.prefix, family.resourceRid, generation);
        const role      = TabularDB.getLoaderRoleName(tableName);

        if (await this.roleExists(role))
            await sql`alter role ${sql.id(role)} nologin`.execute(this.trx);
    }



    // Whatever of it exists. A load still running is cut off: its session ends, its transaction rolls back, and the
    // table's lock is free to drop it.
    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async dropGeneration(principal: Principal.Service, family: TableFamily, generation: number): Promise<void> {

        const tableName = TabularDB.getTableName(family.prefix, family.resourceRid, generation);

        await this.dropTableAndLogin(tableName);
    }



    // Readers see the old generation or this one, never between: the edits made while it was built applied first, then
    // its lookup indexes and statistics, and its loader's login dropped: it's loaded. Holocron points at it once this
    // has committed.
    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async prepareGeneration(
        principal:        Principal.Service,
        family:           TableFamily,
        generation:       number,
        primaryKeyColumn: Ontology.Property.ApiName,
        catchUpEdits:     Ontology.Edit[],
        lookupColumns:    Ontology.Property.ApiName[],
    ): Promise<void> {

        const tableName = TabularDB.getTableName(family.prefix, family.resourceRid, generation);

        await this.applyEditsTo(tableName, primaryKeyColumn, catchUpEdits);
        await this.createPgLookupIndexes(tableName, lookupColumns);

        await sql`analyze ${sql.id(OBJECTS, tableName)}`.execute(this.trx);

        await this.dropLoaderRole(tableName);
    }



    // One action's edits on each of its types' live generations, in one transaction: a read sees the whole action or
    // none of it. In order: a create replaces the object, a modify sets the properties it names, a delete removes it.
    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async applyEdits(principal: Principal.Service, families: FamilyEdits[]): Promise<void> {

        for (const { family, generation, primaryKeyColumn, edits } of families) {
            const tableName = TabularDB.getTableName(family.prefix, family.resourceRid, generation);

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

        const tableName = TabularDB.getTableName(family.prefix, family.resourceRid, generation);

        await TabularIndexDatabase.outsideTransaction(async db => {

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



    // Every generation table of the family but `keep`, and their logins: the one a commit retired, and any a crash
    // left behind.
    @Transactional(TabularIndexDatabase.connectionName)
    @Repository.Operation({ accepts: ['service'] })
    public async dropOthers(principal: Principal.Service, family: TableFamily, keep: number): Promise<void> {

        const kept     = TabularDB.getTableName(family.prefix, family.resourceRid, keep);
        const anyOf    = TabularDB.getTableName(family.prefix, family.resourceRid, 0).replace(/0$/, '[0-9]+');

        const { rows } = await sql<{ name: string }>`
            select tablename as name from pg_tables
            where schemaname = ${OBJECTS} and tablename ~ ${`^${anyOf}$`} and tablename <> ${kept}
        `.execute(this.trx);

        for (const { name } of rows)
            await this.dropTableAndLogin(name);
    }



    // A generation's table with the edits applied, in order.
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



    // Its loader's sessions ended first: their transactions roll back, and the table's lock is free. Then the table,
    // whose one grant goes with it, and the login.
    private async dropTableAndLogin(tableName: string): Promise<void> {

        const role = TabularDB.getLoaderRoleName(tableName);

        await sql`
            select pg_terminate_backend(pid, ${TERMINATE_TIMEOUT_MS}) from pg_stat_activity where usename = ${role}
        `.execute(this.trx);

        await this.trx.schema.withSchema(OBJECTS).dropTable(tableName).ifExists().execute();

        await sql`drop role if exists ${sql.id(role)}`.execute(this.trx);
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
