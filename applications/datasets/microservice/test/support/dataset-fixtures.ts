import { randomUUID } from 'node:crypto';
import { type INestApplicationContext, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { type Catalog, type Dataset, Identity, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { destroyPool } from '@quarry/platform-kernel/db/pool';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { DatasetModule } from '@quarry/datasets-microservice/dataset.module';
import { DatasetService } from '@quarry/datasets-microservice/dataset.service';
import { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { FolderService } from '@quarry/platform-kernel/services/Library/services/folder/folder.service';

/** Datasets on the platform, as the server runs it. */
@Module({ imports: [KernelModule, DatasetModule] })
class DatasetTestModule {}

export class DatasetHarness {

    public readonly datasets: DatasetService;
    public readonly transaction: CatalogService['transactions'];
    public readonly library: LibraryService;
    public readonly folders: FolderService;

    private constructor(
        private readonly app:   INestApplicationContext,
        private readonly owner: Kysely<unknown>,
    ) {
        this.datasets = app.get(DatasetService);
        this.transaction = app.get(CatalogService).transactions;
        this.library = app.get(LibraryService);
        this.folders = app.get(FolderService);
    }

    public static async start(): Promise<DatasetHarness> {
        const owner = new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: requireEnv('DATABASE_URL'), max: 2 }) }) });

        return new DatasetHarness(await NestFactory.createApplicationContext(DatasetTestModule, { logger: false }), owner);
    }

    public async stop(): Promise<void> {
        await this.app.close();
        await destroyPool();
        await this.owner.destroy();
    }

    /** A workspace member (an admin by default: owner of everything), inserted by the owner. */
    public async createUser(workspaceRole: Identity.User.WorkspaceRole = 'admin'): Promise<Principal.User> {
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', ${workspaceRole})`.execute(this.owner);

        return { type: 'user', userRid, workspaceRole };
    }

    public async createProject(principal: Principal.User): Promise<Library.Project.Rid> {
        const rid = Library.Project.createRid();

        await sql`
            insert into library.resource (rid, type, name, created_by)
            values (${rid}, 'project', ${`Test ${randomUUID()}`}, ${principal.userRid})`.execute(this.owner);

        return rid;
    }

    /** A project with a dataset per name, the datasets created by DatasetService as the user. */
    public async createDatasets(principal: Principal.User, names: string[]): Promise<{ projectRid: Library.Project.Rid; datasets: Record<string, Dataset.Rid> }> {
        const projectRid = await this.createProject(principal);
        const datasets: Record<string, Dataset.Rid> = {};

        for (const name of names)
            datasets[name] = (await this.datasets.create(principal, { parentRid: projectRid, name, description: null })).rid;

        return { projectRid, datasets };
    }

    /** How many of the dataset's transactions are open — read by the owner, past RLS. */
    public async openTransactions(datasetRid: Dataset.Rid): Promise<number> {
        const { rows } = await sql<{ n: number }>`
            select count(*)::int as n from catalog.transaction where target_rid = ${datasetRid} and status = 'open'`.execute(this.owner);

        return rows[0].n;
    }

    public async transactionStatus(rid: Catalog.Transaction.Rid): Promise<string | undefined> {
        const { rows } = await sql<{ status: string }>`select status from catalog.transaction where rid = ${rid}`.execute(this.owner);

        return rows[0]?.status;
    }

    /** Get the Nest context's other providers. */
    public get<T>(type: new (...args: never[]) => T): T {
        return this.app.get(type);
    }

    /** The owner's connection, for what a test checks past every policy. */
    public getOwnerDatabase(): Kysely<unknown> {
        return this.owner;
    }
}

function requireEnv(name: string): string {
    const value = process.env[name];

    if (!value)
        throw new Error(`${name} is not set — tests need test/support/env.ts`);

    return value;
}
