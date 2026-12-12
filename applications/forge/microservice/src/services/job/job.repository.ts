import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Forge } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { ForgeDB } from '../../forge.db';

import Build  = Forge.Build;
import Job    = Forge.Job;
import Recipe = Forge.Recipe;

/** A job of the build's plan, one per node, before it's a row: its RID minted. */
export type PlannedJob = Pick<Job, 'rid' | 'recipeRid'>;

/** forge.job. Writes that also touch the build, or a job's message (the durable queue's outbox), are ForgeRepository's. */
@Injectable()
export class JobRepository extends Repository<ForgeDB.Tables> {

    // Roots `queued` (may run at once), the rest `waiting` for their parents.
    @Transactional()
    @Repository.Operation()
    public async insert(
        principal:   Principal,
        build:       Pick<Build, 'rid' | 'plan'>,
        plannedJobs: Record<Job.Rid, PlannedJob>,
    ): Promise<Record<Job.Rid, Job>> {
        const queuedAt = new Date();
        const roots = new Set(build.plan.roots);

        const rows = await this.trx
            .insertInto('forge.job')
            .values(Object.values(plannedJobs).map((plannedJob) => {
                const isRoot = roots.has(plannedJob.recipeRid);

                return {
                    rid:        plannedJob.rid,
                    build_rid:  build.rid,
                    recipe_rid: plannedJob.recipeRid,
                    status:     isRoot ? 'queued' as const : 'waiting' as const,
                    queued_at:  isRoot ? queuedAt : null,
                };
            }))
            .returningAll()
            .execute();

        const jobs: Record<Job.Rid, Job> = {};

        for (const row of rows)
            jobs[row.rid] = ForgeDB.Job.toDomain(row);

        return jobs;
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Job.Rid): Promise<Job | null> {
        const row = await this.trx
            .selectFrom('forge.job')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirst();

        return row ? ForgeDB.Job.toDomain(row) : null;
    }



    // Those the principal can see (RLS).
    @Transactional()
    @Repository.Operation()
    public async getMany(principal: Principal, rids: Job.Rid[]): Promise<Record<Job.Rid, Job>> {
        const jobs: Record<Job.Rid, Job> = {};

        if (rids.length === 0)
            return jobs;

        const rows = await this.trx
            .selectFrom('forge.job')
            .selectAll()
            .where('rid', 'in', rids)
            .execute();

        for (const row of rows)
            jobs[row.rid] = ForgeDB.Job.toDomain(row);

        return jobs;
    }



    @Transactional()
    @Repository.Operation()
    public async listByBuild(principal: Principal, buildRid: Build.Rid): Promise<Job[]> {
        const rows = await this.trx
            .selectFrom('forge.job')
            .selectAll()
            .where('build_rid', '=', buildRid)
            .execute();

        return rows.map(ForgeDB.Job.toDomain);
    }



    // The build's `waiting` jobs for these recipes → `queued`, once, whoever gets there first.
    @Transactional()
    @Repository.Operation()
    public async queueReady(
        principal:  Principal,
        buildRid:   Build.Rid,
        recipeRids: Recipe.Rid[],
    ): Promise<Job[]> {
        if (recipeRids.length === 0)
            return [];

        const rows = await this.trx
            .updateTable('forge.job')
            .set({ status: 'queued', queued_at: new Date() })
            .where('build_rid', '=', buildRid)
            .where('recipe_rid', 'in', recipeRids)
            .where('status', '=', 'waiting')
            .returningAll()
            .execute();

        return rows.map(ForgeDB.Job.toDomain);
    }



    // `queued` → `running`, once per attempt, with its inputs pinned. Null if this attempt isn't waiting to be claimed.
    @Transactional()
    @Repository.Operation()
    public async claim(
        principal: Principal,
        rid:       Job.Rid,
        attempt:   number,
        inputs:    NonNullable<Job['inputs']>,
    ): Promise<Job | null> {
        const now = new Date();

        const row = await this.trx
            .updateTable('forge.job')
            .set({
                status:       'running',
                started_at:   now,
                heartbeat_at: now,
                inputs:       json(inputs),
            })
            .where('rid', '=', rid)
            .where('attempt', '=', attempt)
            .where('status', '=', 'queued')
            .returningAll()
            .executeTakeFirst();

        return row ? ForgeDB.Job.toDomain(row) : null;
    }



    // The attempt's lease renewed. Null if it isn't running (any more).
    @Transactional()
    @Repository.Operation()
    public async heartbeat(principal: Principal, rid: Job.Rid, attempt: number): Promise<Job | null> {
        const row = await this.trx
            .updateTable('forge.job')
            .set({ heartbeat_at: new Date() })
            .where('rid', '=', rid)
            .where('attempt', '=', attempt)
            .where('status', '=', 'running')
            .returningAll()
            .executeTakeFirst();

        return row ? ForgeDB.Job.toDomain(row) : null;
    }



    // The running attempt failed, and its build allows another: back to `queued` as `attempt + 1`, its failure kept
    // as the last one, its inputs pinned again when it's claimed. Null if this attempt wasn't running.
    @Transactional()
    @Repository.Operation()
    public async retry(principal: Principal, rid: Job.Rid, outcome: Job.Outcome): Promise<Job | null> {
        const row = await this.trx
            .updateTable('forge.job')
            .set({
                status:       'queued',
                attempt:      outcome.attempt + 1,
                failure:      outcome.failure ? json(outcome.failure) : null,
                inputs:       null,
                queued_at:    new Date(),
                started_at:   null,
                heartbeat_at: null,
            })
            .where('rid', '=', rid)
            .where('attempt', '=', outcome.attempt)
            .where('status', '=', 'running')
            .returningAll()
            .executeTakeFirst();

        return row ? ForgeDB.Job.toDomain(row) : null;
    }



    // Running attempts with no heartbeat since `before`: their ForgeAgent is gone.
    @Transactional()
    @Repository.Operation()
    public async listSilent(principal: Principal, before: Date): Promise<Job[]> {
        const rows = await this.trx
            .selectFrom('forge.job')
            .selectAll()
            .where('status', '=', 'running')
            .where('heartbeat_at', '<', before)
            .execute();

        return rows.map(ForgeDB.Job.toDomain);
    }



    // How the running attempt ended. Null if this attempt wasn't running.
    @Transactional()
    @Repository.Operation()
    public async finish(principal: Principal, rid: Job.Rid, outcome: Job.Outcome): Promise<Job | null> {
        const row = await this.trx
            .updateTable('forge.job')
            .set({
                status:      outcome.status,
                failure:     outcome.failure ? json(outcome.failure) : null,
                finished_at: new Date(),
            })
            .where('rid', '=', rid)
            .where('attempt', '=', outcome.attempt)
            .where('status', '=', 'running')
            .returningAll()
            .executeTakeFirst();

        return row ? ForgeDB.Job.toDomain(row) : null;
    }



    // These recipes' unfinished jobs in the build → `canceled`.
    @Transactional()
    @Repository.Operation()
    public async cancelUnfinishedOf(
        principal:  Principal,
        buildRid:   Build.Rid,
        recipeRids: Set<Recipe.Rid>,
        finishedAt: Date,
    ): Promise<Job[]> {
        // `in ()` isn't SQL: a leaf's failure has no descendants to cancel.
        if (recipeRids.size === 0)
            return [];

        const rows = await this.trx
            .updateTable('forge.job')
            .set({ status: 'canceled', finished_at: finishedAt })
            .where('build_rid', '=', buildRid)
            .where('recipe_rid', 'in', [...recipeRids])
            .where('status', 'in', [...Job.UNFINISHED])
            .returningAll()
            .execute();

        return rows.map(ForgeDB.Job.toDomain);
    }



    // The build's unfinished jobs → `canceled`.
    @Transactional()
    @Repository.Operation()
    public async cancelUnfinished(principal: Principal, buildRid: Build.Rid, finishedAt: Date): Promise<Job[]> {
        const rows = await this.trx
            .updateTable('forge.job')
            .set({ status: 'canceled', finished_at: finishedAt })
            .where('build_rid', '=', buildRid)
            .where('status', 'in', [...Job.UNFINISHED])
            .returningAll()
            .execute();

        return rows.map(ForgeDB.Job.toDomain);
    }
}
