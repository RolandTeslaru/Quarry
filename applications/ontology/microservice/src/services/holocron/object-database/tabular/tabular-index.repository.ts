import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { sql, type CreateTableBuilder, type RawBuilder } from 'kysely';
import type { Dataset, Forge, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { TabularIndexDatabase } from './tabular-index.database';
import { TabularDB } from './tabular-index.db';

const OBJECTS = TabularDB.OBJECTS_SCHEMA;

// A loader's login works this long: a load that takes longer has to ask again.
const LOADER_TTL_MS = 6 * 60 * 60 * 1000;


// One type's tables on one branch: every generation of them, `ot_<uuid>_g<n>`, and their bookkeeping row. One object,
// not loose arguments: @Transactional checks top-level resource RIDs for liveness against library.resource, which
// lives on the main server, not this one.
export interface TableFamily {
    readonly resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid;
    readonly branch:      Foundations.Branch;
    readonly prefix:      TabularDB.TablePrefix;
}

export interface GenerationTable {
    readonly tableName:  string;
    readonly generation: number;
}

export interface LiveGeneration extends GenerationTable {
    readonly jobRid: Forge.Job.Rid;
}

export type JobConnection = Holocron.API.Generation.Open.Response;

// One type's share of an action: its family, the column holding its primary key, and its edits.
export interface FamilyEdits {
    readonly family:           TableFamily;
    readonly primaryKeyColumn: Ontology.Property.ApiName;
    readonly edits:            Ontology.Edit[];
}


// Holocron's tabular index: each indexed type's objects in one table in `objects`, and in bookkeeping.index which
// generation of it is live. A rebuild writes the next generation beside the live one:
//
//   openGeneration    creates the next generation's empty table. It existing is the lock: a second open is a 409.
//   createLoaderRole  a login that may only INSERT into it, for the job loading it.
//   commitGeneration  the edits made while it was built applied to it, then its Postgres lookup indexes built and
//                     it analyzed, bookkeeping pointed at it, the old table and the login dropped.
//   abortGeneration   drops it and the login, whichever exist.
//   applyEdits        an action's edits on its types' live generations, at once and together: what a read sees until
//                     the next rebuild.
@Injectable()
export class TabularIndexRepository extends Repository(TabularIndexDatabase.database) {




    // Null if the type was never indexed on the branch.
    @Transactional('service')
    public async getLiveGeneration(_principal: Principal.Service, resource: TableFamily): Promise<LiveGeneration | null> {

        const live = await this.trx
            .selectFrom('bookkeeping.index')
            .select(['table_name', 'generation', 'job_rid'])
            .where('resource_rid', '=', resource.resourceRid)
            .where('branch', '=', resource.branch)
            .where('kind', '=', 'tabular')
            .executeTakeFirst();

        if (!live)
            return null;

        return { tableName: live.table_name, generation: live.generation, jobRid: live.job_rid };
    }




    // The generation after the live one: the open one, if its table exists.
    @Transactional('service')
    public async getNextGeneration(principal: Principal.Service, resource: TableFamily): Promise<GenerationTable> {

        const live       = await this.getLiveGeneration(principal, resource);
        const generation = (live?.generation ?? 0) + 1;
        const tableName  = TabularDB.getTableName(resource.prefix, resource.resourceRid, generation);

        return { tableName, generation };
    }




    // A column per property, keyed by the primary key. 409 if it's already open.
    @Transactional('service')
    public async openGeneration(
        principal:        Principal.Service,
        resource:         TableFamily,
        primaryKeyColumn: Ontology.Property.ApiName,
        columns:          Record<Ontology.Property.ApiName, Ontology.Property.Type>,
    ): Promise<GenerationTable> {

        const next = await this.getNextGeneration(principal, resource);

        let table: CreateTableBuilder<string, string> = this.trx.schema
            .withSchema(OBJECTS)
            .createTable(next.tableName);

        for (const [name, type] of Object.entries(columns))
            table = table.addColumn(name, TabularDB.COLUMN_TYPES[type]);

        await table
            .addPrimaryKeyConstraint(`${next.tableName}_pkey`, [primaryKeyColumn])
            .execute();

        return next;
    }




    // A login that may only INSERT into the open generation's table, until it expires. 409 if none is open.
    @Transactional('service')
    public async createLoaderRole(principal: Principal.Service, resource: TableFamily): Promise<JobConnection> {

        const open   = await this.getNextGeneration(principal, resource);
        const isOpen = await this.tableExists(open.tableName);

        if (!isOpen)
            throw new ConflictException(`No index generation of ${resource.resourceRid} is open`);

        const role       = TabularDB.getLoaderRoleName(open.tableName);
        const password   = randomBytes(24).toString('hex');
        const validUntil = new Date(Date.now() + LOADER_TTL_MS).toISOString();

        await sql`
            create role ${sql.id(role)} login password ${sql.lit(password)}
            valid until ${sql.lit(validUntil)} in role holocron_job
        `.execute(this.trx);

        await sql`grant insert on ${sql.id(OBJECTS, open.tableName)} to ${sql.id(role)}`.execute(this.trx);

        return this.getDBConnection(role, password, open.tableName);
    }




    // Readers see the old generation or the new one, never between: the edits made while it was built first, so it goes
    // live with them, then Postgres lookup indexes and statistics, then the pointer moves, and the old table and the
    // loader's login go. Under the family's lock, the catch-up edits read only once it's taken: an action's edit is
    // either among them, or its applyEdits waits and lands on this generation.
    @Transactional('service')
    public async commitGeneration(
        principal:        Principal.Service,
        resource:         TableFamily,
        jobRid:           Forge.Job.Rid,
        source:           Holocron.API.Generation.Commit.Request['source'],
        lookupColumns:    Ontology.Property.ApiName[],
        primaryKeyColumn: Ontology.Property.ApiName,
        getCatchUpEdits:  () => Promise<Ontology.Edit[]>,
    ): Promise<GenerationTable> {

        await this.lockFamily(resource);

        const live         = await this.getLiveGeneration(principal, resource);
        const open         = await this.getNextGeneration(principal, resource);
        const catchUpEdits = await getCatchUpEdits();

        await this.applyEditsTo(open.tableName, primaryKeyColumn, catchUpEdits);
        await this.createPgLookupIndexes(open.tableName, lookupColumns);

        await sql`analyze ${sql.id(OBJECTS, open.tableName)}`.execute(this.trx);

        await this.setLive(resource, open, jobRid, source);

        if (live)
            await this.trx.schema.withSchema(OBJECTS).dropTable(live.tableName).execute();

        await this.dropLoaderRole(open.tableName);

        return open;
    }




    // Safe to repeat; the live generation stays live. Dropping the table takes the login's one grant with it.
    @Transactional('service')
    public async abortGeneration(principal: Principal.Service, resource: TableFamily): Promise<void> {

        const open = await this.getNextGeneration(principal, resource);
        const role = TabularDB.getLoaderRoleName(open.tableName);

        await this.trx.schema.withSchema(OBJECTS).dropTable(open.tableName).ifExists().execute();

        await sql`drop role if exists ${sql.id(role)}`.execute(this.trx);
    }




    // One action's edits on each of its types' live generations, in one transaction: a read sees the whole action or
    // none of it. In order: a create replaces the object, a modify sets the properties it names, a delete removes it.
    // Every family is locked first, in RID order, so two actions on the same types wait for each other instead of
    // deadlocking, and none lands on a generation a commit is replacing. A type never indexed has no live
    // generation: its first build takes its edits in.
    @Transactional('service')
    public async applyEdits(principal: Principal.Service, families: FamilyEdits[]): Promise<void> {

        const ordered = [...families].sort(byResourceRid);

        for (const { family } of ordered)
            await this.lockFamily(family);

        for (const { family, primaryKeyColumn, edits } of ordered) {
            const live = await this.getLiveGeneration(principal, family);

            if (!live)
                continue;

            await this.applyEditsTo(live.tableName, primaryKeyColumn, edits);
        }
    }




    // The family's advisory lock, held until this transaction ends. Commits and actions' applies take it first, so
    // they run one after the other per type.
    private async lockFamily(family: TableFamily): Promise<void> {

        const key = `${family.prefix}:${family.resourceRid}:${family.branch}`;

        await sql`select pg_advisory_xact_lock(hashtext(${key}))`.execute(this.trx);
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




    private async tableExists(tableName: string): Promise<boolean> {

        const qualified = `${OBJECTS}.${tableName}`;
        const { rows }  = await sql<{ table: string | null }>`select to_regclass(${qualified}) as table`.execute(this.trx);

        return rows[0].table !== null;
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

        for (const [position, column] of columns.entries())
            await this.trx.schema
                .withSchema(OBJECTS)
                .createIndex(`${tableName}_i${position}`)
                .on(tableName)
                .column(column)
                .execute();
    }




    // Points bookkeeping at this generation: built by this job, from this source dataset version.
    private async setLive(
        resource:   TableFamily,
        generation: GenerationTable,
        jobRid:     Forge.Job.Rid,
        source:     Holocron.API.Generation.Commit.Request['source'],
    ): Promise<void> {

        const live = {
            table_name:         generation.tableName,
            generation:         generation.generation,
            source_dataset_rid: source.datasetRid,
            source_sequence:    source.sequence,
            job_rid:            jobRid,
        };

        await this.trx
            .insertInto('bookkeeping.index')
            .values({
                resource_rid: resource.resourceRid,
                branch:       resource.branch,
                kind:         'tabular',
                ...live,
            })
            .onConflict((conflict) => conflict
                .columns(['resource_rid', 'branch', 'kind'])
                .doUpdateSet({ ...live, committed_at: new Date() }))
            .execute();
    }




    // Its one grant goes first: a role can't be dropped while it holds a grant on a table that still stands.
    private async dropLoaderRole(tableName: string): Promise<void> {

        const role = sql.id(TabularDB.getLoaderRoleName(tableName));

        await sql`revoke insert on ${sql.id(OBJECTS, tableName)} from ${role}`.execute(this.trx);
        await sql`drop role ${role}`.execute(this.trx);
    }
}



// The order families are locked in, the same for every action.
function byResourceRid(a: FamilyEdits, b: FamilyEdits): number {
    return a.family.resourceRid.localeCompare(b.family.resourceRid);
}
