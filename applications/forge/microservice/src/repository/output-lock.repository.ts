import { ConflictException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Forge, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import type { ForgeDB } from '../forge.db';

import Build    = Forge.Build;
import Job      = Forge.Job;
import Resource = Library.Resource;

/**
 * forge.output_lock: which job will write each resource on a branch. A build takes all its outputs' when it's
 * created, or none; each job's are released when it finishes. Taking and releasing are parts of ForgeRepository's
 * writes, never on their own.
 */
@Injectable()
export class OutputLockRepository extends Repository<ForgeDB.Tables> {

    // Each resource locked for the job that writes it. 409 naming those another build holds, and none is taken.
    @Transactional()
    @Repository.Operation()
    public async take(
        principal: Principal,
        build:     Pick<Build, 'rid' | 'branch'>,
        writers:   Record<Resource.Rid, Job.Rid>,
    ): Promise<void> {
        const resourceRids = Object.keys(writers) as Resource.Rid[];

        if (resourceRids.length === 0)
            return;

        const taken = await this.trx
            .insertInto('forge.output_lock')
            .values(resourceRids.map((resourceRid) => ({
                resource_rid: resourceRid,
                branch:       build.branch,
                build_rid:    build.rid,
                job_rid:      writers[resourceRid],
            })))
            .onConflict((conflict) => conflict.columns(['resource_rid', 'branch']).doNothing())
            .returning('resource_rid')
            .execute();

        const takenRids = new Set<string>();

        for (const row of taken)
            takenRids.add(row.resource_rid);

        const held: Resource.Rid[] = [];

        for (const resourceRid of resourceRids)
            if (!takenRids.has(resourceRid))
                held.push(resourceRid);

        // Thrown inside the transaction: the locks taken above roll back with it.
        if (held.length > 0)
            throw new ConflictException(`Already being built: ${held.join(', ')}`);
    }



    @Transactional()
    @Repository.Operation()
    public async release(principal: Principal, jobs: Pick<Job, 'rid'>[]): Promise<void> {
        if (jobs.length === 0)
            return;

        const jobRids: Job.Rid[] = [];

        for (const job of jobs)
            jobRids.push(job.rid);

        await this.trx
            .deleteFrom('forge.output_lock')
            .where('job_rid', 'in', jobRids)
            .execute();
    }
}
