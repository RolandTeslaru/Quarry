import { Injectable, NotFoundException } from '@nestjs/common';
import { type Catalog, type Dataset, Forge } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RecipeService } from '../recipe/recipe.service';
import { JobRepository } from './job.repository';

/** What built a version: the job, and the recipe it ran. */
export interface BuiltWith {
    readonly job:    Forge.Job;
    readonly recipe: Forge.Recipe;
}

/** ForgeAgents act through the server as the system: they carry no user. */
export const AGENT = Principal.SELF('forge.agent');

/**
 * A job: read by users, and kept alive by a ForgeAgent (as the system). What its runtime reads and writes
 * while it runs is asked of each resource's owner, with the job's scoped token (Forge.Recipe.getJobScope),
 * never of Forge. Claiming and finishing move the build, so they're ForgeService's.
 */
@Injectable()
export class JobService {

    constructor(
        private readonly repository: JobRepository,
        private readonly recipes:    RecipeService,
    ) {}

    /** For each dataset whose newest version a job committed: that job, and the recipe it ran. */
    public async getBuiltWith(
        principal: Principal,
        versions:  Record<Dataset.Rid, Catalog.Transaction | null>,
    ): Promise<Record<Dataset.Rid, BuiltWith>> {
        const committers: Record<Dataset.Rid, Forge.Job.Rid> = {};

        // Only a job's version names one: an upload or a schema edit has none.
        for (const version of Object.values(versions))
            if (version?.provenance.type === 'forge-job')
                committers[version.datasetRid] = version.provenance.jobRid;

        const jobs = await this.repository.getMany(principal, Object.values(committers));
        const recipeRids: Forge.Recipe.Rid[] = [];

        for (const job of Object.values(jobs))
            recipeRids.push(job.recipeRid);

        const recipes = await this.recipes.getMany(principal, recipeRids);
        const builtWith: Record<Dataset.Rid, BuiltWith> = {};

        for (const datasetRid of Object.keys(committers) as Dataset.Rid[]) {
            const job = jobs[committers[datasetRid]];

            if (job)
                builtWith[datasetRid] = { job, recipe: recipes[job.recipeRid] };
        }

        return builtWith;
    }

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

    /** Running attempts with no heartbeat since `before`: their ForgeAgent is gone. */
    public async listSilent(principal: Principal, before: Date): Promise<Forge.Job[]> {
        return this.repository.listSilent(principal, before);
    }

        /** Renews the attempt's lease. `stop` once it isn't running — its build was canceled or failed. */
    public async heartbeatJob(rid: Forge.Job.Rid, attempt: number): Promise<Forge.API.Agent.Heartbeat.Response> {
        const job = await this.repository.heartbeat(AGENT, rid, attempt);

        return { action: job ? 'continue' : 'stop' };
    }
}
