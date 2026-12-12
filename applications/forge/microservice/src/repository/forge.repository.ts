import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Forge, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { DurableEventHandle, DurableQueueHandle, InjectDurableEvent, InjectDurableQueue } from '@quarry/platform-kernel/infra/durable';
import { JobRepository, type PlannedJob } from '../services/job/job.repository';
import type { ForgeDB } from '../forge.db';
import { BuildRepository, type NewBuild } from '../services/build/build.repository';
import { OutputLockRepository } from './output-lock.repository';

import Build    = Forge.Build;
import Job      = Forge.Job;
import Recipe   = Forge.Recipe;
import RunJob   = Forge.Queue.RunJob;
import Resource = Library.Resource;


// The `forge` schema's writes that span builds and jobs. Each is one method here, so it's one transaction: the
// sub-repositories' calls join it. The pieces of these writes (insert, lock, end, …) stay private, so a service can't
// commit half. Builds, jobs and recipes on their own are BuildService's, JobService's and RecipeService's.
//
// Jobs reach ForgeAgents through a durable queue (docs/design/durable-queues.md): a job's message is added in the
// transaction that schedules it, and acked in the one that claims it or ends its build.
//
// Lock order, everywhere: the build row before any job row. Another order deadlocks, and sibling jobs finishing
// at once each see the other's outcome.
@Injectable()
export class ForgeRepository extends Repository<ForgeDB.Tables> {

    constructor(
        private readonly builds:      BuildRepository,
        private readonly jobs:        JobRepository,
        private readonly outputLocks: OutputLockRepository,

        @InjectDurableQueue(Forge.DurableQueue.RunJob)
        private readonly runJobQueue: DurableQueueHandle<typeof RunJob.Definition>,

        @InjectDurableEvent(Forge.DurableEvent.JobSucceeded)
        private readonly jobSucceededEvent: DurableEventHandle<typeof Forge.DurableEvent.JobSucceeded>,

        @InjectDurableEvent(Forge.DurableEvent.JobFailed)
        private readonly jobFailedEvent: DurableEventHandle<typeof Forge.DurableEvent.JobFailed>,

        @InjectDurableEvent(Forge.DurableEvent.BuildCanceled)
        private readonly buildCanceledEvent: DurableEventHandle<typeof Forge.DurableEvent.BuildCanceled>,
    ) {
        super();
    }



    // The build, its jobs, each output locked for the job that writes it, and its roots' messages. 409 if another
    // build holds one of the outputs.
    @Transactional()
    @Repository.Operation()
    public async initializeBuild(
        principal:   Principal,
        build:       NewBuild,
        plannedJobs: Record<Job.Rid, PlannedJob>,
        writers:     Record<Resource.Rid, Job.Rid>,
    ): Promise<Record<Job.Rid, Job>> {

        await this.builds.insert(principal, build);

        // Nothing out of date: a build with nothing to do, finished as it starts.
        if (Object.keys(plannedJobs).length === 0) {
            await this.builds.end(principal, build.rid, 'succeeded', new Date());

            return {};
        }

        const jobs = await this.jobs.insert(principal, build, plannedJobs);

        await this.outputLocks.take(principal, build, writers);

        const roots: Job[] = [];

        for (const job of Object.values(jobs))
            if (job.status === 'queued')
                roots.push(job);

        await this.enqueueJobs(roots);

        return jobs;
    }



    // Null if the build had already finished; otherwise the jobs canceled.
    @Transactional()
    @Repository.Operation()
    public async cancelBuild(principal: Principal, rid: Build.Rid): Promise<Job[] | null> {

        await this.builds.lock(principal, rid);

        const finishedAt = new Date();

        const canceled = await this.jobs.cancelUnfinished(principal, rid, finishedAt);
        const ended    = await this.builds.end(principal, rid, 'canceled', finishedAt);

        if (!ended) {
            // A finished build has no unfinished jobs, so nothing was canceled above — unless that broke.
            if (canceled.length > 0)
                throw new Error(`Build ${rid} had finished with unfinished jobs`);

            return null;
        }

        await this.withdrawJobs(canceled);
        await this.outputLocks.release(principal, canceled);

        // Its canceled jobs neither fail nor succeed: this says it ended, to whoever waits on it (Holocron).
        await this.buildCanceledEvent.publish([{ payload: { buildRid: rid }, eventId: rid }]);

        return canceled;
    }



    // As the build's failure strategy says: the failed job's descendants are canceled, or every unfinished job is.
    // The build ends, failed, once nothing is left unfinished.
    @Transactional()
    @Repository.Operation()
    public async cancelForFailure(principal: Principal, failed: Job): Promise<Job[]> {

        const build      = await this.builds.lock(principal, failed.buildRid);
        const finishedAt = new Date();

        let canceled: Job[];

        if (build.failureStrategy.onJobFailure === 'cancel-build') {
            canceled = await this.jobs.cancelUnfinished(principal, build.rid, finishedAt);
        }
        else {
            const descendants = Build.Plan.getDescendants(build.plan, failed.recipeRid);

            canceled = await this.jobs.cancelUnfinishedOf(principal, build.rid, descendants, finishedAt);
        }

        await this.endBuildIfDone(principal, build.rid);
        await this.withdrawJobs(canceled);
        await this.outputLocks.release(principal, canceled);

        return canceled;
    }



    // A ForgeAgent claims the job, its inputs pinned. Null if this attempt isn't waiting to be claimed.
    @Transactional()
    @Repository.Operation()
    public async claimJob(
        principal: Principal,
        rid:       Job.Rid,
        attempt:   number,
        inputs:    NonNullable<Job['inputs']>,
    ): Promise<Job | null> {

        const job = await this.jobs.claim(principal, rid, attempt, inputs);

        if (!job)
            return null;

        await this.withdrawJobs([job]);

        return job;
    }



    // Records how the running attempt ended, releases its outputs, and advances its build: on success, each child
    // whose parents have all succeeded is queued. A failure its build's strategy allows another attempt for is
    // queued again instead (`queued`, `attempt + 1`), its outputs still its own. Null if this attempt wasn't
    // running.
    @Transactional()
    @Repository.Operation()
    public async finishJob(
        principal: Principal,
        rid:       Job.Rid,
        outcome:   Job.Outcome,
    ): Promise<{ job: Job; queued: Job[] } | null> {

        const build = await this.builds.lockForJob(principal, rid);

        if (outcome.status === 'failed' && outcome.attempt <= build.failureStrategy.jobRetryCount)
            return this.retryJob(principal, rid, outcome);

        const job = await this.jobs.finish(principal, rid, outcome);

        if (!job)
            return null;

        await this.outputLocks.release(principal, [job]);

        const event = { payload: { job }, eventId: job.rid };

        let queued: Job[] = [];

        // Its runtime committed what it wrote before reporting, so a child, pinning its inputs when it's claimed,
        // reads the new versions.
        if (outcome.status === 'succeeded') {
            queued = await this.queueReadyChildren(principal, build, job);

            await this.jobSucceededEvent.publish([event]);
        }
        else {
            await this.jobFailedEvent.publish([event]);
        }

        await this.enqueueJobs(queued);
        await this.endBuildIfDone(principal, job.buildRid);

        return { job, queued };
    }



    // The failed attempt's next, queued: its message added beside it.
    private async retryJob(
        principal: Principal,
        rid:       Job.Rid,
        outcome:   Job.Outcome,
    ): Promise<{ job: Job; queued: Job[] } | null> {

        const job = await this.jobs.retry(principal, rid, outcome);

        if (!job)
            return null;

        await this.enqueueJobs([job]);

        return { job, queued: [] };
    }



    // Their run-job messages, into the outbox, in the transaction that queued them.
    private async enqueueJobs(jobs: Job[]): Promise<void> {

        const entries: { message: RunJob.Job; jobId: string }[] = [];

        for (const job of jobs) {
            const message = Job.getQueueMessage(job);

            entries.push({
                message,
                jobId: RunJob.getQueueJobId(message),
            });
        }

        await this.runJobQueue.add(entries);
    }



    // Claimed, or never to be: their messages out of the outbox. A waiting job never had one: a no-op.
    private async withdrawJobs(jobs: Job[]): Promise<void> {

        const jobIds: string[] = [];

        for (const job of jobs) {
            const message = Job.getQueueMessage(job);

            jobIds.push(RunJob.getQueueJobId(message));
        }

        await this.runJobQueue.ack(jobIds);
    }



    // The finished job's children whose parents have all succeeded: `waiting → queued`.
    private async queueReadyChildren(principal: Principal, build: Build, finished: Job): Promise<Job[]> {

        const jobs = await this.jobs.listByBuild(principal, finished.buildRid);

        const succeeded = new Set<Recipe.Rid>();

        for (const job of jobs)
            if (job.status === 'succeeded')
                succeeded.add(job.recipeRid);

        const ready = Build.Plan.getReadyChildren(build.plan, finished.recipeRid, succeeded);

        return this.jobs.queueReady(principal, finished.buildRid, ready);
    }



    // No job left unfinished: the build succeeded, or failed if one of them did.
    private async endBuildIfDone(principal: Principal, buildRid: Build.Rid): Promise<void> {

        const jobs = await this.jobs.listByBuild(principal, buildRid);

        if (jobs.some((job) => Job.UNFINISHED.includes(job.status)))
            return;

        let status: 'succeeded' | 'failed' = 'succeeded';

        if (jobs.some((job) => job.status === 'failed'))
            status = 'failed';

        await this.builds.end(principal, buildRid, status, new Date());
    }
}
