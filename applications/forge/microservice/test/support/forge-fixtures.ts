import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import axios, { type AxiosInstance } from 'axios';
import { Queue } from 'bullmq';
import { SignJWT } from 'jose';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { Catalog, CodeWorkspace, Dataset, type Durable, Forge, Foundations, type Gatekeeper, Identity, Library } from '@quarry/shared/domain';
import { QUEUE_PREFIX, redisConnection } from '@quarry/shared/server/redis';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { destroyPool } from '@quarry/platform-kernel/db/pool';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { startTestServer } from '@quarry/platform-kernel/testing/test-server';
import { CatalogService } from '@quarry/catalog-microservice';
import { TransactionService } from '@quarry/catalog-microservice/services/transaction/transaction.service';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { DurableQueues } from '@quarry/platform-kernel/infra/durable';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ForgeService } from '@quarry/forge-microservice/forge.service';
import { JobService } from '@quarry/forge-microservice/services/job/job.service';
import { RecipeService } from '@quarry/forge-microservice/services/recipe/recipe.service';
import { StalenessService } from '@quarry/forge-microservice/services/staleness/staleness.service';
import { ForgeModule } from '@quarry/forge-microservice/forge.module';

export const MAIN = Foundations.MAIN_BRANCH;

/** A recipe to publish, by dataset name: what it reads, what it writes. */
export interface RecipeShape {
    readonly name:    string;
    readonly inputs:  string[];
    readonly outputs: string[];
    /** A snapshot of each output, unless a test says otherwise. */
    readonly outputTransaction?: Forge.Recipe.OutputTransaction;
}

/** The workspace and commit a recipe's transform is taken from. */
export interface RecipeCode {
    readonly workspaceRid: CodeWorkspace.Rid;
    readonly commit:       CodeWorkspace.Git.Commit;
}

/** For tests whose jobs never run code (the test plays the agent). */
const MADE_UP_CODE: RecipeCode = {
    workspaceRid: CodeWorkspace.Rid.parse('ri.code-workspace.main.workspace.01a1729a-975b-70de-8141-89cca28b34d2'),
    commit:       CodeWorkspace.Git.Commit.parse('a'.repeat(40)),
};

/** Forge on the platform — Catalog with it, as Forge imports it — as the server runs them. */
@Module({ imports: [KernelModule, ForgeModule] })
class ForgeTestModule {}

/**
 * Forge's module, with Catalog's, in this process on the platform and serving HTTP (startTestServer) — its
 * transactions on Forge's roles, as the server runs them — plus what Forge tests need around it. Users,
 * projects and grants are the platform's to write: the fixtures write them through the owner's connection;
 * datasets and their versions through Catalog, as the user.
 */
export class ForgeHarness {

    public readonly forge:   ForgeService;
    public readonly jobs:    JobService;
    public readonly recipes: RecipeService;
    public readonly staleness: StalenessService;
    public readonly durableQueues: DurableQueues;
    /** Catalog, as Forge calls it. */
    public readonly catalog: CatalogService;

    /** Catalog's transactions, as a job's runner writes its outputs: in-process, as the job's principal. */
    public readonly transactions: TransactionService;
    public readonly library: LibraryService;

    /** The ForgeAgents' queue, to see what was pushed. */
    public readonly runJobQueue = new Queue(Forge.Queue.RunJob.Definition.name, { connection: redisConnection(), prefix: QUEUE_PREFIX });

    private constructor(
        private readonly app:   NestExpressApplication,
        private readonly owner: Kysely<unknown>,
    ) {
        this.forge = app.get(ForgeService);
        this.jobs = app.get(JobService);
        this.recipes = app.get(RecipeService);
        this.staleness = app.get(StalenessService);
        this.durableQueues = app.get(DurableQueues);
        this.catalog = app.get(CatalogService);
        this.transactions = app.get(TransactionService);
        this.library = app.get(LibraryService);
    }

    /** Get the Nest context's other services. */
    public get<T>(type: new (...args: never[]) => T): T {
        return this.app.get(type);
    }

    public static async start(): Promise<ForgeHarness> {
        const owner = new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: requireEnv('DATABASE_URL'), max: 2 }) }) });

        return new ForgeHarness(await startTestServer(ForgeTestModule), owner);
    }

    public async stop(): Promise<void> {
        await this.runJobQueue.close();
        await this.app.close();
        await destroyPool();
        await this.owner.destroy();
    }

    /** The test server's HTTP API, as the user — with a token signed as GoTrue's are. */
    public async getApi(principal: Principal.User, baseURL = requireEnv('QUARRY_SERVER_URL')): Promise<AxiosInstance> {
        const token = await new SignJWT({})
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(Foundations.Rid.parse(principal.userRid).locator)
            .setAudience('authenticated')
            .setExpirationTime('1h')
            .sign(new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET')));

        return axios.create({ baseURL, headers: { authorization: `Bearer ${token}` } });
    }

    /** A workspace member (an admin by default: owner of everything), inserted directly. */
    public async createUser(workspaceRole: Identity.User.WorkspaceRole = 'admin'): Promise<Principal.User> {
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', ${workspaceRole})`.execute(this.owner);

        return { type: 'user', userRid, workspaceRole };
    }

    /**
     * A project with a dataset per name — the project the Library's, in the main server: the owner writes it
     * here. Datasets named in `withData` get one committed version (a one-row CSV, uploaded to Catalog), so
     * builds may use them as inputs.
     */
    public async createDatasets(
        principal: Principal.User,
        names:     string[],
        withData:  string[] = [],
    ): Promise<{ projectRid: Dataset['parentRid']; datasets: Record<string, Dataset.Rid> }> {
        const projectRid = Library.Project.createRid();
        const datasets: Record<string, Dataset.Rid> = {};

        await sql`
            insert into library.resource (rid, type, name, created_by)
            values (${projectRid}, 'project', ${`Test ${randomUUID()}`}, ${principal.userRid})`.execute(this.owner);

        for (const name of names) {
            const dataset = await this.catalog.datasets.create(principal, { parentRid: projectRid, name, description: null });

            datasets[name] = dataset.rid;

            if (withData.includes(name))
                await this.commitVersion(principal, dataset.rid);
        }

        return { projectRid, datasets };
    }

    /**
     * Publishes the recipes, producer = the project (any library resource will do). Returns them by recipe name.
     * Recipe `A` runs transform `pkg.A.A` of `code` — a made-up workspace and commit unless a test gives a real one —
     * whose parameters are named after the datasets.
     */
    public async publish(
        principal:   Principal.User,
        producerRid: Dataset['parentRid'],
        datasets:    Record<string, Dataset.Rid>,
        shapes:      RecipeShape[],
        branch:      Foundations.Branch = MAIN,
        code:        RecipeCode = MADE_UP_CODE,
    ): Promise<Record<string, Forge.Recipe>> {
        const recipes = await this.recipes.publish(principal, producerRid, branch, shapes.map((shape) => ({
            runtimeConfig: Forge.Runtime.Config.Schema.parse({
                type:          'code-workspace',
                workspaceRid:  code.workspaceRid,
                commit:        code.commit,
                transform:     `pkg.${shape.name}.${shape.name}`,
                inputMapping:  Object.fromEntries(shape.inputs.map((name) => [name, datasets[name]])),
                outputMapping: Object.fromEntries(shape.outputs.map((name) => [name, datasets[name]])),
            }),
            inputs:  Object.fromEntries(shape.inputs.map((name) => [datasets[name], { kind: 'dataset' as const, gatekeeperAction: 'read' as const }])),
            outputs: Object.fromEntries(shape.outputs.map((name) => [datasets[name], { kind: 'dataset' as const, transaction: shape.outputTransaction ?? { type: 'snapshot' as const } }])),
            compute:           { cpuCores: 1, memoryGb: 4 },
        })));

        return Object.fromEntries(shapes.map((shape, index) => [shape.name, recipes[index]]));
    }

    /** A manual build of these datasets on main — a failure cancelling its descendants, unless asked otherwise. */
    public async build(
        principal:    Principal.User,
        datasetRids:  Dataset.Rid[],
        onJobFailure: Forge.Build.FailureStrategy.OnJobFailure = 'cancel-descendants',
    ): Promise<Forge.API.CreateBuild.Response> {
        return this.buildTarget(principal, { type: 'manual', resourceRids: datasetRids }, onJobFailure);
    }

    /** A build of this target on main — of what's out of date, unless forced. */
    public async buildTarget(
        principal:    Principal.User,
        target:       Forge.Build.Target,
        onJobFailure: Forge.Build.FailureStrategy.OnJobFailure = 'cancel-descendants',
        forceBuild = false,
    ): Promise<Forge.API.CreateBuild.Response> {
        return this.forge.startBuild(principal, {
            branch:           MAIN,
            fallbackBranches: [],
            target,
            forceBuild,
            failureStrategy:  { onJobFailure, jobRetryCount: 0 },
        });
    }

    /**
     * Plays a job's runner: claim; open the job's datasets as its principal; commit them if it succeeded, abort them
     * if not; then finish with that outcome. Returns the job as claimed.
     */
    public async run(job: Forge.Job, status: 'succeeded' | 'failed' = 'succeeded'): Promise<Forge.Job> {
        const { job: claimed, recipe, token } = (await this.forge.claimJob(job.rid, job.attempt))!;
        const principal = await this.getRuntimePrincipal(token);
        const opened    = await this.transactions.openMany(principal, Forge.Recipe.getDatasetOutputs(recipe));
        const byDataset = Object.fromEntries(opened.map((transaction) => [transaction.datasetRid, transaction.rid]));

        if (status === 'succeeded')
            await this.catalog.commitMany(principal, byDataset);
        else
            await this.transactions.abortMany(principal, byDataset);

        await this.forge.finishJob(job.rid, {
            attempt: job.attempt,
            status,
            failure: status === 'failed' ? { message: 'test failure' } : null,
        });

        return claimed;
    }

    /** The build's jobs now, by the name of the recipe each runs. */
    public async jobsByRecipe(
        principal: Principal.User,
        buildRid:  Forge.Build.Rid,
        recipes:     Record<string, Forge.Recipe>,
    ): Promise<{ build: Forge.Build; jobs: Record<string, Forge.Job> }> {
        const found = await this.forge.getBuild(principal, buildRid);
        const names = Object.fromEntries(Object.entries(recipes).map(([name, recipe]) => [recipe.rid, name]));

        return {
            build: found.build,
            jobs:  Object.fromEntries(Object.values(found.jobs).map((job) => [names[job.recipeRid], job])),
        };
    }

    /** The statuses of the build's jobs, by recipe name — the shape most assertions check. */
    public async statuses(
        principal: Principal.User,
        buildRid:  Forge.Build.Rid,
        recipes:     Record<string, Forge.Recipe>,
    ): Promise<Record<string, Forge.Job.Status>> {
        const { jobs } = await this.jobsByRecipe(principal, buildRid, recipes);

        return Object.fromEntries(Object.entries(jobs).map(([name, job]) => [name, job.status]));
    }

    /** As a job's runner acts: its own token (from the claim, scoped to its resources), verified. */
    public getRuntimePrincipal(token: string): Promise<Principal.User> {
        return this.get(IdentityService).verifyUserToken(token);
    }

    /** Gives a member a role on a resource (and everything under it), as `granter` — granting is the main server's; the owner writes it here. */
    public async grant(granter: Principal.User, resourceRid: Library.Resource.Rid, member: Principal.User, role: Gatekeeper.Role.Name): Promise<void> {
        await sql`
            insert into gatekeeper.role_grant (resource_rid, user_rid, role, granted_by)
            values (${resourceRid}, ${member.userRid}, ${role}, ${granter.userRid})`.execute(this.owner);
    }

    /** Removes a member's role on a resource; the owner writes it here. */
    public async revoke(resourceRid: Library.Resource.Rid, member: Principal.User): Promise<void> {
        await sql`delete from gatekeeper.role_grant where resource_rid = ${resourceRid} and user_rid = ${member.userRid}`.execute(this.owner);
    }

    /** A declarer's lineage edges on a branch as `upstream → downstream`, sorted; the owner reads them, whoever can see them. */
    public async getLineage(declaredByRid: Library.Resource.Rid, branch: Foundations.Branch = MAIN): Promise<string[]> {
        const { rows } = await sql<{ upstream_rid: string; downstream_rid: string }>`
            select upstream_rid, downstream_rid from library.lineage_edge
             where declared_by_rid = ${declaredByRid} and branch = ${branch}`.execute(this.owner);

        return rows.map((row) => `${row.upstream_rid} → ${row.downstream_rid}`).sort();
    }

    /** How many rows of `table` have `value` in `column`; the owner reads it, past row-level security. */
    public async countRows(table: string, column: string, value: string): Promise<number> {
        const { rows } = await sql<{ count: string }>`
            select count(*) from ${sql.table(table)} where ${sql.ref(column)} = ${value}`.execute(this.owner);

        return Number(rows[0].count);
    }

    /** Trashes a resource whatever its type — the Library app's, in the main server; the owner writes it here. */
    public async trash(principal: Principal.User, rid: Library.Resource.Rid): Promise<void> {
        await sql`update library.resource set trashed_at = now(), trashed_by = ${principal.userRid} where rid = ${rid}`.execute(this.owner);
    }

    /** Takes it out of the trash; the owner writes it here. */
    public async restore(rid: Library.Resource.Rid): Promise<void> {
        await sql`update library.resource set trashed_at = null, trashed_by = null where rid = ${rid}`.execute(this.owner);
    }

        /** A dataset's current version on main — Catalog's HTTP API, as the user. */
    public async version(principal: Principal.User, datasetRid: Dataset.Rid): Promise<Catalog.Version> {
        const { version } = await Catalog.API.Dataset.getVersion(await this.getApi(principal), datasetRid);

        return version;
    }

    /** Simulates a failure the code can't produce on demand: sets a job's status directly. */
    public async setStatus(jobRid: Forge.Job.Rid, status: Forge.Job.Status): Promise<void> {
        await sql`update forge.job set status = ${status} where rid = ${jobRid}`.execute(this.owner);
    }

    /** A job attempt's run-job message in the outbox (null: acked, or never added) — what the sweep sends again until acked. */
    public async getOutboxMessage(job: Pick<Forge.Job, 'rid' | 'attempt'>): Promise<{ sentAt: Date | null; sends: number } | null> {
        const { rows } = await sql<{ sent_at: Date | null; sends: number }>`
            select sent_at, sends from durable.outbox
             where queue_name = ${Forge.Queue.RunJob.Definition.name} and job_id = ${Forge.Queue.RunJob.getQueueJobId(Forge.Job.getQueueMessage(job))}`.execute(this.owner);

        return rows[0] ? { sentAt: rows[0].sent_at, sends: rows[0].sends } : null;
    }

    /** Simulates a job's message sent `minutes` ago and never acked. */
    public async backdateSent(job: Pick<Forge.Job, 'rid' | 'attempt'>, minutes: number): Promise<void> {
        await sql`
            update durable.outbox set sent_at = now() - make_interval(mins => ${minutes})
             where queue_name = ${Forge.Queue.RunJob.Definition.name} and job_id = ${Forge.Queue.RunJob.getQueueJobId(Forge.Job.getQueueMessage(job))}`.execute(this.owner);
    }

    /** Listens to a durable event on a test queue, as a listener's migration would declare it; the owner writes it here. */
    public async listen(topic: Durable.Event.Topic, queueName: string): Promise<void> {
        await sql`insert into durable.event_listener (topic, queue_name) values (${topic}, ${queueName})`.execute(this.owner);
    }

    /** Stops the test queue listening, and drops what it was sent. */
    public async unlisten(queueName: string): Promise<void> {
        await sql`delete from durable.event_listener where queue_name = ${queueName}`.execute(this.owner);
        await sql`delete from durable.outbox where queue_name = ${queueName}`.execute(this.owner);
    }

    /** What the test queue was sent and hasn't acked, oldest first: each message's id and payload. */
    public async getEvents<P>(queueName: string): Promise<{ eventId: string; payload: P }[]> {
        const { rows } = await sql<{ job_id: string; payload: P }>`
            select job_id, payload from durable.outbox where queue_name = ${queueName} order by id`.execute(this.owner);

        return rows.map((row) => ({ eventId: row.job_id, payload: row.payload }));
    }

    /** The resources a build holds locked, sorted. */
    public async getOutputLocks(buildRid: Forge.Build.Rid): Promise<string[]> {
        const { rows } = await sql<{ resource_rid: string }>`
            select resource_rid from forge.output_lock where build_rid = ${buildRid} order by resource_rid`.execute(this.owner);

        return rows.map((row) => row.resource_rid);
    }

    /** How many transactions are open on a dataset: a claimed job's, or an upload's. */
    public async openTransactions(datasetRid: Dataset.Rid): Promise<number> {
        const { rows } = await sql<{ n: number }>`
            select count(*)::int as n from catalog.transaction where dataset_rid = ${datasetRid} and status = 'open'`.execute(this.owner);

        return rows[0].n;
    }

    /** The transaction a job's runtime opened on a dataset: Catalog records the job, from its token's provenance. */
    public async getJobTransaction(job: Pick<Forge.Job, 'rid'>, datasetRid: Dataset.Rid): Promise<{ rid: Catalog.Transaction.Rid; status: string } | undefined> {
        const { rows } = await sql<{ rid: Catalog.Transaction.Rid; status: string }>`
            select rid, status from catalog.transaction where dataset_rid = ${datasetRid} and provenance ->> 'jobRid' = ${job.rid}`.execute(this.owner);

        return rows[0];
    }

    /** A Catalog transaction's type and incremental mark (Forge can't read them; the test can). */
    public async transactionWrite(rid: Catalog.Transaction.Rid): Promise<{ type: string; incremental: unknown } | undefined> {
        const { rows } = await sql<{ type: string; incremental: unknown }>`select type, incremental from catalog.transaction where rid = ${rid}`.execute(this.owner);

        return rows[0];
    }

    /** The status of a Catalog transaction (Forge can't read them; the test can). */
    public async transactionStatus(rid: Catalog.Transaction.Rid): Promise<string | undefined> {
        const { rows } = await sql<{ status: string }>`select status from catalog.transaction where rid = ${rid}`.execute(this.owner);

        return rows[0]?.status;
    }

    public async commitVersion(principal: Principal.User, datasetRid: Dataset.Rid): Promise<void> {
        await Catalog.API.Dataset.upload(await this.getApi(principal), datasetRid, { mode: 'snapshot' }, new Blob(['n\n1\n']), 'part-0.csv');
    }
}

function requireEnv(name: string): string {
    const value = process.env[name];

    if (!value)
        throw new Error(`${name} is not set — tests need test/support/env.ts`);

    return value;
}
