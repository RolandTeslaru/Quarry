import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { sql, type CreateTableBuilder } from 'kysely';
import type { Dataset, Forge, Foundations, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { json, requireEnv } from '@quarry/platform-kernel/db/table';
import { TabularIndexDatabase } from './tabular-index.database';
import { TabularIndexDB } from './tabular-index.db';

const OBJECTS = TabularIndexDB.OBJECTS_SCHEMA;

// A loader's login works this long: a load that takes longer has to ask again.
const LOADER_TTL_MS = 6 * 60 * 60 * 1000;


// What one tabular index belongs to. One object, not loose arguments: @Transactional checks top-level resource RIDs
// for liveness against library.resource, which lives on the main server, not this one.
export interface IndexedResource {
    readonly resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid;
    readonly branch:      Foundations.Branch;
    readonly prefix:      TabularIndexDB.TablePrefix;
}

export interface VersionTable {
    readonly tableName: string;
    readonly version:   number;
}

export interface LiveVersion extends VersionTable {
    readonly jobRid: Forge.Job.Rid;
}

export type JobConnection = Ontology.API.Runtime.OpenIndexVersion.Response;


// Holocron's tabular index: each indexed type's objects in one table in `objects`, and in bookkeeping.index which
// version of it is live. A rebuild writes the next version beside the live one:
//
//   openVersion       creates the next version's empty table. It existing is the lock: a second open is a 409.
//   createLoaderRole  a login that may only INSERT into it, for the job loading it.
//   commitVersion     indexes and analyzes it, points bookkeeping at it, drops the old table and the login.
//   abortVersion      drops it and the login, whichever exist.
@Injectable()
export class TabularIndexRepository extends Repository(TabularIndexDatabase.database) {




    // Null if the type was never indexed on the branch.
    @Transactional('service')
    public async getLiveVersion(_principal: Principal.Service, resource: IndexedResource): Promise<LiveVersion | null> {

        const live = await this.trx
            .selectFrom('bookkeeping.index')
            .select(['table_name', 'version', 'job_rid'])
            .where('resource_rid', '=', resource.resourceRid)
            .where('branch', '=', resource.branch)
            .where('kind', '=', 'tabular')
            .executeTakeFirst();

        if (!live)
            return null;

        return { tableName: live.table_name, version: live.version, jobRid: live.job_rid };
    }




    // The version after the live one: the open one, if its table exists.
    @Transactional('service')
    public async getNextVersion(principal: Principal.Service, resource: IndexedResource): Promise<VersionTable> {

        const live      = await this.getLiveVersion(principal, resource);
        const version   = (live?.version ?? 0) + 1;
        const tableName = TabularIndexDB.getTableName(resource.prefix, resource.resourceRid, version);

        return { tableName, version };
    }




    // A column per property, keyed by the primary key. 409 if it's already open.
    @Transactional('service')
    public async openVersion(
        principal:  Principal.Service,
        resource:   IndexedResource,
        primaryKey: Ontology.Property.ApiName,
        columns:    Record<Ontology.Property.ApiName, Ontology.Property.Type>,
    ): Promise<VersionTable> {

        const next = await this.getNextVersion(principal, resource);

        let table: CreateTableBuilder<string, string> = this.trx.schema
            .withSchema(OBJECTS)
            .createTable(next.tableName);

        for (const [name, type] of Object.entries(columns))
            table = table.addColumn(name, TabularIndexDB.COLUMN_TYPES[type]);

        await table
            .addPrimaryKeyConstraint(`${next.tableName}_pkey`, [primaryKey])
            .execute();

        return next;
    }




    // A login that may only INSERT into the open version's table, until it expires. 409 if none is open.
    @Transactional('service')
    public async createLoaderRole(principal: Principal.Service, resource: IndexedResource): Promise<JobConnection> {

        const open   = await this.getNextVersion(principal, resource);
        const isOpen = await this.tableExists(open.tableName);

        if (!isOpen)
            throw new ConflictException(`No index version of ${resource.resourceRid} is open`);

        const role       = TabularIndexDB.getLoaderRoleName(open.tableName);
        const password   = randomBytes(24).toString('hex');
        const validUntil = new Date(Date.now() + LOADER_TTL_MS).toISOString();

        await sql`
            create role ${sql.id(role)} login password ${sql.lit(password)}
            valid until ${sql.lit(validUntil)} in role holocron_job
        `.execute(this.trx);

        await sql`grant insert on ${sql.id(OBJECTS, open.tableName)} to ${sql.id(role)}`.execute(this.trx);

        return this.getDBConnection(role, password, open.tableName);
    }




    // Readers see the old version or the new one, never between: indexes and statistics first, then the pointer
    // moves, and the old table and the loader's login go.
    @Transactional('service')
    public async commitVersion(
        principal:      Principal.Service,
        resource:       IndexedResource,
        jobRid:         Forge.Job.Rid,
        inputs:         Record<Dataset.Rid, Dataset.Sequence>,
        indexedColumns: Ontology.Property.ApiName[],
    ): Promise<VersionTable> {

        const live = await this.getLiveVersion(principal, resource);
        const open = await this.getNextVersion(principal, resource);

        await this.createIndexes(open.tableName, indexedColumns);

        await sql`analyze ${sql.id(OBJECTS, open.tableName)}`.execute(this.trx);

        await this.setLive(resource, open, jobRid, inputs);

        if (live)
            await this.trx.schema.withSchema(OBJECTS).dropTable(live.tableName).execute();

        await this.dropLoaderRole(open.tableName);

        return open;
    }




    // Safe to repeat; the live version stays live. Dropping the table takes the login's one grant with it.
    @Transactional('service')
    public async abortVersion(principal: Principal.Service, resource: IndexedResource): Promise<void> {

        const open = await this.getNextVersion(principal, resource);
        const role = TabularIndexDB.getLoaderRoleName(open.tableName);

        await this.trx.schema.withSchema(OBJECTS).dropTable(open.tableName).ifExists().execute();

        await sql`drop role if exists ${sql.id(role)}`.execute(this.trx);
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




    // The link keys' indexes, built after the load: cheaper than keeping them up while the rows pour in.
    private async createIndexes(tableName: string, columns: Ontology.Property.ApiName[]): Promise<void> {

        for (const [position, column] of columns.entries())
            await this.trx.schema
                .withSchema(OBJECTS)
                .createIndex(`${tableName}_i${position}`)
                .on(tableName)
                .column(column)
                .execute();
    }




    // Points bookkeeping at this version: built by this job, from these inputs.
    private async setLive(
        resource: IndexedResource,
        version:  VersionTable,
        jobRid:   Forge.Job.Rid,
        inputs:   Record<Dataset.Rid, Dataset.Sequence>,
    ): Promise<void> {

        const live = {
            table_name: version.tableName,
            version:    version.version,
            inputs:     json(inputs),
            job_rid:    jobRid,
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

        const role = sql.id(TabularIndexDB.getLoaderRoleName(tableName));

        await sql`revoke insert on ${sql.id(OBJECTS, tableName)} from ${role}`.execute(this.trx);
        await sql`drop role ${role}`.execute(this.trx);
    }
}
