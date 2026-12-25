import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Forge } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { ForgeDB } from '../../forge.db';

import API   = Forge.API;
import Build = Forge.Build;
import Job   = Forge.Job;

/** A build as created: the database fills in its status, who and when. */
export type NewBuild = Omit<Build, 'status' | 'createdBy' | 'createdAt' | 'finishedAt'>;

/** forge.build. Writes that also touch its jobs belong on ForgeRepository. */
@Injectable()
export class BuildRepository extends Repository<ForgeDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async insert(principal: Principal, build: NewBuild): Promise<void> {
        await this.trx
            .insertInto('forge.build')
            .values({
                rid:               build.rid,
                branch:            build.branch,
                fallback_branches: build.fallbackBranches,
                target:            json(build.target),
                plan:              json(build.plan),
                force_build:       build.forceBuild,
                failure_strategy:  json(build.failureStrategy),
                created_by:        Principal.actorOf(principal),
                schedule_rid:      build.scheduleRid,
            })
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Build.Rid): Promise<Build | null> {
        const row = await this.trx
            .selectFrom('forge.build')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirst();

        return row ? ForgeDB.Build.toDomain(row) : null;
    }



    // Newest first, older than `before`; with a resource, only builds targeting it; with a schedule, only those it
    // started. Paging by the last build seen keeps the pages still while new builds start.
    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, filter: API.ListBuilds.Query): Promise<Build[]> {
        let query = this.trx
            .selectFrom('forge.build')
            .selectAll()
            .orderBy('created_at', 'desc')
            .orderBy('rid', 'desc')
            .limit(filter.limit);

        if (filter.resourceRid)
            query = query.where(sql<boolean>`target -> 'resourceRids' ? ${filter.resourceRid}`);

        if (filter.scheduleRid)
            query = query.where('schedule_rid', '=', filter.scheduleRid);

        if (filter.before)
            query = query.where(sql<boolean>`(created_at, rid) < (select created_at, rid from forge.build where rid = ${filter.before})`);

        const rows = await query.execute();

        return rows.map(ForgeDB.Build.toDomain);
    }



    // Holds the build's row until the transaction ends, so its jobs finishing at once take turns.
    @Transactional()
    @Repository.Operation()
    public async lock(principal: Principal, rid: Build.Rid): Promise<Build> {
        const row = await this.trx
            .selectFrom('forge.build')
            .selectAll()
            .where('rid', '=', rid)
            .forUpdate()
            .executeTakeFirstOrThrow();

        return ForgeDB.Build.toDomain(row);
    }



    // `lock`, for the build of this job.
    @Transactional()
    @Repository.Operation()
    public async lockForJob(principal: Principal, jobRid: Job.Rid): Promise<Build> {
        const row = await this.trx
            .selectFrom('forge.build')
            .selectAll()
            .where('rid', '=', this.trx.selectFrom('forge.job').select('build_rid').where('rid', '=', jobRid))
            .forUpdate()
            .executeTakeFirstOrThrow();

        return ForgeDB.Build.toDomain(row);
    }



    // A running build ends with `status`. False if it had already ended.
    @Transactional()
    @Repository.Operation()
    public async end(
        principal:  Principal,
        rid:        Build.Rid,
        status:     Exclude<Build.Status, 'running'>,
        finishedAt: Date,
    ): Promise<boolean> {
        const result = await this.trx
            .updateTable('forge.build')
            .set({ status, finished_at: finishedAt })
            .where('rid', '=', rid)
            .where('status', '=', 'running')
            .executeTakeFirst();

        return Number(result.numUpdatedRows) > 0;
    }
}
