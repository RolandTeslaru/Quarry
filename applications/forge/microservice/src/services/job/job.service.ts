import { Injectable, NotFoundException } from '@nestjs/common';
import type { Forge } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { JobRepository } from './job.repository';

/** ForgeAgents act through the server as the system: they carry no user. */
export const AGENT = Principal.SELF('forge.agent');

/**
 * A job: read by users, and kept alive by a ForgeAgent (as the system). What its runtime reads and writes
 * while it runs is asked of each resource's owner, with the job's scoped token (Forge.Recipe.getJobScope),
 * never of Forge. Claiming and finishing move the build, so they're ForgeService's.
 */
@Injectable()
export class JobService {

    constructor(private readonly repository: JobRepository) {}

    public async getJob(principal: Principal, rid: Forge.Job.Rid): Promise<Forge.Job> {
        const job = await this.repository.get(principal, rid);

        if (!job)
            throw new NotFoundException('Not found');

        return job;
    }

    /** These jobs, by RID — those the principal can see. */
    public async getJobs(principal: Principal, rids: Forge.Job.Rid[]): Promise<Record<Forge.Job.Rid, Forge.Job>> {
        return this.repository.getMany(principal, rids);
    }

    public async listByBuild(principal: Principal, buildRid: Forge.Build.Rid): Promise<Forge.Job[]> {
        return this.repository.listByBuild(principal, buildRid);
    }

    /** Renews the attempt's lease. `stop` once it isn't running — its build was canceled or failed. */
    public async heartbeatJob(rid: Forge.Job.Rid, attempt: number): Promise<Forge.API.Agent.Heartbeat.Response> {
        const job = await this.repository.heartbeat(AGENT, rid, attempt);

        return { action: job ? 'continue' : 'stop' };
    }
}
