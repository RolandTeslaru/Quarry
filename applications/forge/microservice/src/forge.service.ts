import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type Dataset, Forge, Foundations, Gatekeeper, Library } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { RealtimeService } from '@quarry/platform-kernel/services/Realtime/realtime.service';
import { DurableEventHandle, DurableQueueHandle, InjectDurableEvent, InjectDurableQueue } from '@quarry/platform-kernel/infra/durable';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { CatalogService } from '@quarry/catalog-microservice';
import { ForgeRepository } from './repository/forge.repository';
import { RecipeService, type PublishedRecipe } from './services/recipe/recipe.service';
import { StalenessService } from './services/staleness/staleness.service';
import { AGENT, JobService } from './services/job/job.service';
import type { PlannedJob } from './services/job/job.repository';

import API = Forge.API;
import Build = Forge.Build;
import Job = Forge.Job;
import Recipe = Forge.Recipe;
import Resource = Library.Resource;

const log = System.log.withContext('Forge');

const SWEEP = Principal.SELF('forge.sweep.silent-jobs');

// A ForgeAgent heartbeats every 10 s: this many minutes without one, its job's agent is gone.
const SILENT_MINUTES = 2;

// When this server started: heartbeats sent before it couldn't be recorded.
const STARTED_AT = new Date();


// Forge's one way in, for other applications and the main server: builds here; recipes and staleness are RecipeService's and
// StalenessService's, Forge's own.
//
// initializeBuild() in order:
//   1. The recipes the target asks for: its own (manual), with everything upstream (upstream), or only what lies
//      between the inputs and the targets (connecting).
//   2. Their plan, refused if it has a cycle; write on every output, read on every input.
//   3. Unless forced, only the recipes writing a dataset that needs rebuilding.
//   4. One job per recipe, each output locked for it, the roots queued — in one transaction.
//
// The ForgeAgents run the jobs: they claim here, which pins the inputs and hands the runtime a scoped token,
// heartbeat through JobService, and finish here, which advances the build. What a job writes, its runtime opens and
// commits itself, through each output's owner: Forge never touches it.
@Injectable()
export class ForgeService {

    constructor(
        private readonly gatekeeper: GatekeeperService,

        private readonly recipes:    RecipeService,
        private readonly staleness:  StalenessService,
        private readonly jobs:       JobService,
        private readonly catalog:    CatalogService,
        private readonly identity:   IdentityService,
        private readonly repository: ForgeRepository,
        private readonly realtime:   RealtimeService,

        @InjectDurableQueue(Forge.DurableQueue.RunJob)
        private readonly runJobQueue: DurableQueueHandle<typeof Forge.Queue.RunJob.Definition>,
        @InjectDurableEvent(Forge.DurableEvent.JobSucceeded)
        private readonly durableJobSucceededEvent: DurableEventHandle<typeof Forge.DurableEvent.JobSucceeded>,
        @InjectDurableEvent(Forge.DurableEvent.JobFailed)
        private readonly durableJobFailedEvent: DurableEventHandle<typeof Forge.DurableEvent.JobFailed>,
        @InjectDurableEvent(Forge.DurableEvent.BuildCanceled)
        private readonly durableBuildCanceledEvent: DurableEventHandle<typeof Forge.DurableEvent.BuildCanceled>,
    ) {}




    // Needs write on every output and read on every input. A schedule's firing names it: its build says which started it.
    public async startBuild(
        principal:   Principal,
        request:     API.CreateBuild.Request,
        scheduleRid: Forge.Schedule.Rid | null = null,
    ): Promise<API.CreateBuild.Response> {

        const { branch, fallbackBranches, target, forceBuild, failureStrategy } = request;
        const branches = [branch, ...fallbackBranches];

        if (branch !== Foundations.MAIN_BRANCH)
            throw new BadRequestException('Builds run on main until datasets have other branches');

        // A target the principal can't see, or that's trashed, is a 404 — before RLS hides its recipe.
        await this.gatekeeper.assertAll(principal, 'discover', target.resourceRids);

        let recipes = await this.getTargetRecipes(principal, target, branches);
        let plan    = this.createPlan(recipes);

        await this.assertPermissionsOnPlan(principal, recipes);

        if (!forceBuild) {
            recipes = await this.getRecipesToRun(principal, plan, recipes, branches);
            plan    = this.createPlan(recipes);
        }

        const buildRid          = Build.createRid();
        const { jobs, writers } = this.planJobs(recipes);

        const created = await this.repository.initializeBuild(
            principal,
            { rid: buildRid, branch, fallbackBranches, target, plan, forceBuild, failureStrategy, scheduleRid },
            jobs,
            writers,
        );

        log.info(`Created ${buildRid}: ${Object.keys(created).length} job(s)`);

        this.announce(Object.values(created));

        await this.runJobQueue.relay();

        return this.getBuild(principal, buildRid);
    }




    // Builds the principal can see (RLS: discover on a target), newest first.
    public async listBuilds(principal: Principal, query: API.ListBuilds.Query): Promise<Build[]> {
        return this.repository.build.list(principal, query);
    }




    // Three reads, no shared snapshot needed: a job that moves in between shows up through realtime.
    public async getBuild(principal: Principal, rid: Build.Rid): Promise<API.GetBuild.Response> {

        const build = await this.repository.build.get(principal, rid);

        if (!build)
            throw new NotFoundException('Not found');

        const listed = await this.jobs.listByBuild(principal, rid);
        const jobs: API.GetBuild.Response['jobs'] = {};

        for (const job of listed)
            jobs[job.rid] = job;

        // Every recipe in its plan: one per job.
        const recipes = await this.recipes.getMany(principal, Foundations.getKeys(build.plan.children));

        return { build, jobs, recipes };
    }

    // A job as it is now: for another application tracking one (Holocron, a generation's opener). 404 if not visible.
    public async getJob(principal: Principal, rid: Job.Rid): Promise<Job> {
        return this.jobs.get(principal, rid);
    }

    /** A producer publishing its recipes on a branch: a workspace's passing check run as its pusher, a source's syncs. */
    public async publishRecipes(principal: Principal, producerRid: Resource.Rid, branch: Foundations.Branch, recipes: PublishedRecipe[]): Promise<Recipe[]> {
        return this.recipes.publish(principal, producerRid, branch, recipes);
    }




    // Needs write on every target, asserted first: under RLS alone a viewer's cancel would match nothing and read
    // as "finished meanwhile".
    public async cancelBuild(principal: Principal, rid: Build.Rid): Promise<API.CancelBuild.Response> {

        const { build } = await this.getBuild(principal, rid);

        // A build whose target was trashed meanwhile can still be stopped.
        await this.gatekeeper.assertAll(principal, 'write', build.target.resourceRids, { allowTrashed: true });

        // A canceled job's late finish is refused: its agent hears it on the next heartbeat and stops its runtime.
        const canceled = await this.repository.cancelBuild(principal, rid);

        if (!canceled)
            throw new ConflictException('Build finished meanwhile');

        this.announce(canceled);

        await this.durableBuildCanceledEvent.relay();

        log.info(`Canceled ${rid}`);

        return this.getBuild(principal, rid);
    }




    // Once per attempt, from queued. Pins each input, and hands its runtime a token for the build's starter:
    // scoped to the job's own resources, and naming the job as what its writes came from. Also the job that built the
    // outputs last, for a transform that compares its inputs with what that job read. Null if this attempt isn't waiting
    // to be claimed.
    public async claimJob(rid: Job.Rid, attempt: number): Promise<Job.Claim | null> {

        const waiting = await this.jobs.get(AGENT, rid);
        const recipe  = await this.recipes.get(AGENT, waiting.recipeRid);
        const inputs  = await this.pinInputs(recipe);
        const lastJob = await this.getLastJob(recipe);

        // The FK guarantees the build; builds are started by people until schedules exist.
        const build   = (await this.repository.build.get(AGENT, waiting.buildRid))!;

        const job = await this.repository.claimJob(AGENT, rid, attempt, inputs);

        if (!job)
            return null;

        this.announce([job]);

        log.info(`Claimed ${rid} (attempt ${attempt})`);

        const token = await this.identity.mintUserToken(build.createdBy!, 'forge-job', {
            scope:      Recipe.getJobScope(recipe),
            provenance: {
                type:     'forge-job',
                buildRid: job.buildRid,
                jobRid:   job.rid,
            },
        });

        return { job, recipe, token, lastJob };
    }




    // False once the attempt isn't running: its build was canceled, or failed.
    public async heartbeatJob(rid: Job.Rid, attempt: number): Promise<boolean> {
        return this.jobs.heartbeat(rid, attempt);
    }



    // Null unless this attempt is the one running: another attempt's, or its build was canceled meanwhile.
    public async finishJob(rid: Job.Rid, outcome: Job.Outcome): Promise<Job | null> {
        return this.updateJobOutcome(rid, outcome);
    }




    // Running attempts whose ForgeAgent stopped heartbeating, each finished as failed: tried again while its build
    // allows, failed otherwise. One that finished meanwhile is left as it is.
    @Sweep(Forge.Sweep.SilentJobs.Definition)
    public async sweepSilentJobs(): Promise<Forge.Sweep.SilentJobs.Result> {

        const silentSince = new Date(Date.now() - SILENT_MINUTES * 60_000);

        // A heartbeat can't land while the server is down: none counts as missed until it has been up that long.
        if (STARTED_AT > silentSince)
            return { retried: 0, failed: 0 };

        const silent = await this.jobs.listSilent(SWEEP, silentSince);

        let retried = 0;
        let failed  = 0;

        for (const job of silent) {
            const finished = await this.updateJobOutcome(job.rid, {
                attempt: job.attempt,
                status:  'failed',
                failure: { message: `Its ForgeAgent stopped reporting for ${SILENT_MINUTES} minutes` },
            });

            if (finished?.status === 'queued')
                retried += 1;

            if (finished?.status === 'failed')
                failed += 1;
        }

        return { retried, failed };
    }




    // The targets' own recipes, everything upstream of them, or only what connects the inputs to them.
    private async getTargetRecipes(principal: Principal, target: Build.Target, branches: Foundations.Branch[]): Promise<Record<Recipe.Rid, Recipe>> {

        switch (target.type) {
            case 'manual':
                return this.recipes.forResources.get(principal, target.resourceRids, branches);

            case 'upstream':
                return this.recipes.forResources.getUpstream(principal, target.resourceRids, branches);

            case 'connecting': {
                const upstream   = await this.recipes.forResources.getUpstream(principal, target.resourceRids, branches);
                const connecting = Build.getConnectingRecipes(upstream, target.inputRids);

                if (Object.keys(connecting).length === 0)
                    throw new ConflictException('Nothing connects the inputs to the targets');

                return connecting;
            }
        }
    }




    private createPlan(recipes: Record<Recipe.Rid, Recipe>): Build.Plan {

        try {
            return Build.Plan.create(recipes);
        }
        catch (error) {
            if (error instanceof Build.Plan.CycleError)
                throw new ConflictException(error.message);

            throw error;
        }
    }




    // Write on every output, every input at its own action; an input this build doesn't write must have data already.
    private async assertPermissionsOnPlan(principal: Principal, recipes: Record<Recipe.Rid, Recipe>): Promise<void> {

        const { outputs, inputs, inputActions } = Recipe.getResources(recipes);

        await this.gatekeeper.assertAll(principal, 'write', outputs);
        await this.assertInputActions(principal, inputActions);

        const external: Dataset.Rid[] = [];

        for (const input of inputs)
            if (!outputs.has(input))
                external.push(input);

        await this.catalog.datasets.assertNotEmpty(principal, external);
    }




    // One check per action, over every input that needs it.
    private async assertInputActions(principal: Principal, inputActions: Gatekeeper.Scope): Promise<void> {

        const byAction: Partial<Record<Gatekeeper.Action.Name, Library.Resource.Rid[]>> = {};

        for (const rid of Foundations.getKeys(inputActions)) {
            const action = inputActions[rid];

            byAction[action] ??= [];
            byAction[action].push(rid);
        }

        for (const action of Foundations.getKeys(byAction))
            await this.gatekeeper.assertAll(principal, action, byAction[action]!);
    }




    // The recipes writing a dataset that needs rebuilding; the rest are read as they are.
    private async getRecipesToRun(
        principal: Principal,
        plan:      Build.Plan,
        recipes:   Record<Recipe.Rid, Recipe>,
        branches:  Foundations.Branch[],
    ): Promise<Record<Recipe.Rid, Recipe>> {

        const rebuild = await this.staleness.getDatasetsToRebuild(principal, plan, recipes, branches);
        const toRun: Record<Recipe.Rid, Recipe> = {};

        for (const recipe of Object.values(recipes))
            for (const rid in recipe.outputs)
                if (rebuild.has(rid as Dataset.Rid))
                    toRun[recipe.rid] = recipe;

        return toRun;
    }




    // One job per recipe, and each of its outputs locked for it.
    private planJobs(recipes: Record<Recipe.Rid, Recipe>): { jobs: Record<Job.Rid, PlannedJob>; writers: Record<Resource.Rid, Job.Rid> } {

        const jobs:    Record<Job.Rid, PlannedJob> = {};
        const writers: Record<Resource.Rid, Job.Rid> = {};

        for (const recipe of Object.values(recipes)) {
            const job = { rid: Job.createRid(), recipeRid: recipe.rid };

            jobs[job.rid] = job;

            for (const rid in recipe.outputs)
                writers[rid as Resource.Rid] = job.rid;
        }

        return { jobs, writers };
    }




    // Each input at its newest version: what the job reads, whatever is committed meanwhile.
    private async pinInputs(recipe: Recipe): Promise<NonNullable<Job['inputs']>> {

        const inputs: NonNullable<Job['inputs']> = {};

        for (const rid of Recipe.getDatasetInputs(recipe)) {
            const dataset = await this.catalog.datasets.get(AGENT, rid);

            inputs[rid] = dataset.lastSequence;
        }

        return inputs;
    }




    // The job that built the outputs' newest versions: null if no job built them, after an upload say. One job writes
    // all of a recipe's outputs, so any one of them names it.
    private async getLastJob(recipe: Recipe): Promise<Job | null> {

        const outputRids = Object.keys(recipe.outputs) as Dataset.Rid[];

        const versions  = await this.catalog.datasets.getLatestTransactions(AGENT, outputRids);
        const builtWith = await this.jobs.getBuiltWith(AGENT, versions);

        const [built] = Object.values(builtWith);

        return built?.job ?? null;
    }




    // The attempt's outcome recorded and its build advanced: the children it queued, or, failed, what that cancels;
    // a retried attempt just goes back to the queue. Null if this attempt wasn't running.
    private async updateJobOutcome(rid: Job.Rid, outcome: Job.Outcome): Promise<Job | null> {

        const finished = await this.repository.finishJob(AGENT, rid, outcome);

        if (!finished)
            return null;

        const { job, queued } = finished;

        // In the order they were committed: this job and the children it queued, then what failing cancels.
        this.announce([job, ...queued]);

        // Its runtime committed or aborted what it wrote already.
        if (job.status === 'failed')
            await this.cancelForFailure(job);

        if (job.status === 'queued')
            log.info(`Retrying ${rid} as attempt ${job.attempt}: ${outcome.failure?.message}`);
        else
            log.info(`Finished ${rid}: ${job.status}, ${queued.length} job(s) queued`);

        await this.runJobQueue.relay();

        if (job.status === 'succeeded')
            await this.durableJobSucceededEvent.relay();

        if (job.status === 'failed')
            await this.durableJobFailedEvent.relay();

        return job;
    }




    // What the failed job's build says a failure cancels: its descendants, or the whole build.
    private async cancelForFailure(failed: Job): Promise<void> {

        const canceled = await this.repository.cancelForFailure(AGENT, failed);

        this.announce(canceled);
    }




    // Each job's new state, to whoever watches its build.
    private announce(jobs: Job[]): void {

        for (const job of jobs)
            this.realtime.emitEvent({
                ...Forge.Event.create('forge:job:updated', { job }),
                channel: Forge.Event.getChannel(job.buildRid),
            });
    }
}
