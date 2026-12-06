import { Processor } from '@nestjs/bullmq';
import type { OnModuleInit } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Forge, Kubes } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { KubesService } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';
import { ForgeService } from '../../forge.service';
import {
    FORGE_JOB_RUNNER_METADATA,
    FORGE_JOB_SPEC_METADATA,
    type ForgeJobOutcome,
    type ForgeJobRun,
    type ForgeJobSpecGetter,
} from './forge-job-runner.decorator';

/** Who keeps jobs' pods. */
const FORGE = Principal.SELF('forge');

/** How often a running job's lease is renewed. */
const HEARTBEAT_INTERVAL_MS = 10_000;

type Outcome = ForgeJobOutcome;

type RuntimeType = Forge.Runtime.Config['type'];



// Takes jobs from `forge.run-job` — as many at once as the server has job slots (FORGE_JOB_SLOTS) — and runs each
// attempt in a Kubes job (docs/design/forge-runtimes.md): made from its runtime type's spec, with what the type's
// `@ForgeJobSpec` adds, then handed to the type's `@ForgeJobRunner`, which does the work through execs and says how it
// ended. Its lease is renewed meanwhile, and its Kubes job deleted once it ends, or its build is canceled.
//
//   onModuleInit  finds the `@ForgeJobRunner` and `@ForgeJobSpec` methods
//   handle        claims it (queued → running, with its recipe and the job's token), runs it, finishes it;
//                 `skipped` if it isn't waiting to be claimed, or was canceled while it ran
//   runJob        the principal it acts as (its token, verified once), its Kubes job, and its runner's answer
@Processor(Forge.Queue.RunJob.Definition.name, { concurrency: Env.JOB_SLOTS })
export class RunJobProcessor extends JobProcessor<typeof Forge.Queue.RunJob.Definition> implements OnModuleInit {

    protected readonly definition = Forge.Queue.RunJob.Definition;

    private readonly log = System.log.withContext('RunJob');

    private readonly runners: Partial<Record<RuntimeType, ForgeJobRun>> = {};

    private readonly specs: Partial<Record<RuntimeType, ForgeJobSpecGetter>> = {};

    constructor(
        private readonly forge:     ForgeService,
        private readonly kubes:     KubesService,
        private readonly identity:  IdentityService,
        private readonly discovery: DiscoveryService,
        private readonly scanner:   MetadataScanner,
        private readonly reflector: Reflector,
    ) {
        super();
    }



    public onModuleInit(): void {

        for (const wrapper of this.discovery.getProviders()) {
            const instance = wrapper.instance as Record<string, ForgeJobRun & ForgeJobSpecGetter> | undefined;

            if (!instance || typeof instance !== 'object')
                continue;

            for (const name of this.scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
                const runs = this.reflector.get<RuntimeType | undefined>(FORGE_JOB_RUNNER_METADATA, instance[name]);
                const adds = this.reflector.get<RuntimeType | undefined>(FORGE_JOB_SPEC_METADATA, instance[name]);

                if (runs)
                    this.runners[runs] = (claim, principal, kubesJob) => instance[name](claim, principal, kubesJob);

                if (adds)
                    this.specs[adds] = (claim, principal) => instance[name](claim, principal);
            }
        }
    }



    protected async handle(message: Forge.Queue.RunJob.Job): Promise<Forge.Queue.RunJob.Result> {

        const { jobRid, attempt } = message;

        const claimed = await this.forge.claimJob(jobRid, attempt);

        if (!claimed)
            return { status: 'skipped' };

        this.log.info(`Picked up ${jobRid} (attempt ${attempt})`, {
            build:   claimed.job.buildRid,
            recipe:  claimed.recipe.rid,
            runtime: claimed.recipe.runtimeConfig.type,
        });

        let outcome: Outcome;

        // Anything failing on the way (no image, no room, the runtime breaking the protocol) fails the attempt.
        try {
            outcome = await this.runJob(message, claimed);
        }
        catch (error) {
            outcome = { status: 'failed', failure: { message: getMessage(error) } };
        }

        const finished = await this.forge.finishJob(jobRid, { attempt, ...outcome });

        // Canceled while it ran: its build canceled, or a failure canceled it.
        if (!finished)
            return { status: 'skipped' };

        this.log.info(`Finished ${jobRid}: ${outcome.status}`);

        return { status: outcome.status };
    }



    private async runJob(message: Forge.Queue.RunJob.Job, claimed: Forge.Job.Claim): Promise<Outcome> {

        let kubesJob: Kubes.Job | null = null;

        const heartbeats = setInterval(() => void this.renewLease(message, kubesJob), HEARTBEAT_INTERVAL_MS);

        try {
            const { type } = claimed.recipe.runtimeConfig;

            // Who the job acts as: its build's starter, scoped to the job, as its token says.
            const principal = await this.identity.verifyUserToken(claimed.token);

            // Forge's spec, and whatever the type's runner adds to it: its files, setup and environment.
            const spec     = Forge.Runtime.getJobSpec(claimed.recipe, Env.IMAGE_TAG);
            const addition = await this.specs[type]?.(claimed, principal);

            kubesJob = await this.kubes.jobs.create(FORGE, {
                ...spec,
                ...addition,
                env: { ...spec.env, ...addition?.env },
            });

            const runner = this.runners[type];

            if (!runner)
                throw new Error(`Nothing runs ${type} jobs: no @ForgeJobRunner('${type}')`);

            return await runner(claimed, principal, kubesJob);
        }
        finally {
            clearInterval(heartbeats);

            if (kubesJob)
                await this.kubes.jobs.delete(FORGE, kubesJob);
        }
    }



    // Not running any more: its build was canceled, or a failure canceled the job.
    private async renewLease(message: Forge.Queue.RunJob.Job, kubesJob: Kubes.Job | null): Promise<void> {

        const { jobRid, attempt } = message;

        const running = await this.forge.jobs.heartbeat(jobRid, attempt);

        if (!running && kubesJob) {
            this.log.info(`Stopping ${jobRid}: its build was canceled`);
            await this.kubes.jobs.delete(FORGE, kubesJob);
        }
    }
}



function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
