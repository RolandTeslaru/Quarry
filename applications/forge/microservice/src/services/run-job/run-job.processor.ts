import { Processor } from '@nestjs/bullmq';
import type { OnModuleInit } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Forge, Kubes } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { KubesService, type ExecStream } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';
import { ForgeService } from '../forge/forge.service';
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

/** The one request a job's runtime gets. */
const RUN_REQUEST_ID = 1;

type Outcome = ForgeJobOutcome;

type RuntimeType = Forge.Runtime.Config['type'];



// Takes jobs from `forge.run-job` — as many at once as the server has job slots (FORGE_JOB_SLOTS) — and runs each
// attempt in a Kubes job from its runtime's image (docs/design/forge-runtimes.md). The runtime does the work, opening
// and committing its outputs itself; here it's only started, talked to and reported. Its lease is renewed meanwhile,
// and its Kubes job deleted once the answer says stop.
//
// A runtime type with a `@ForgeJobRunner` method gets its Kubes job handed to that method instead, which drives it
// through execs (a prototype: only code-workspace has one).
//
//   onModuleInit  finds the `@ForgeJobRunner` methods
//   handle        claims it (queued → running, with its recipe and the runtime's token), runs it, finishes it;
//                 `skipped` if it isn't waiting to be claimed, or was canceled while it ran
//   runJob        its Kubes job, and its runner's or its runtime's answer
//   handleStream  the stdio conversation: ready, the Run request, its log, its response
@Processor(Forge.Queue.RunJob.Definition.name, { concurrency: Env.JOB_SLOTS })
export class RunJobProcessor extends JobProcessor<typeof Forge.Queue.RunJob.Definition> implements OnModuleInit {

    protected readonly definition = Forge.Queue.RunJob.Definition;

    private readonly log = System.log.withContext('RunJob');

    private readonly runners: Partial<Record<RuntimeType, ForgeJobRun>> = {};

    private readonly specs: Partial<Record<RuntimeType, ForgeJobSpecGetter>> = {};

    constructor(
        private readonly forge:     ForgeService,
        private readonly kubes:     KubesService,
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
                    this.runners[runs] = (claim, kubesJob) => instance[name](claim, kubesJob);

                if (adds)
                    this.specs[adds] = (claim) => instance[name](claim);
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

            // Forge's spec, and whatever the type's runner adds to it: its files, setup and environment.
            const spec     = Forge.Runtime.getJobSpec(claimed.recipe, Env.IMAGE_TAG, Env.JOB_SERVER_URL);
            const addition = await this.specs[type]?.(claimed);

            kubesJob = await this.kubes.job.create(FORGE, {
                ...spec,
                ...addition,
                env: { ...spec.env, ...addition?.env },
            });

            const runner = this.runners[type];

            if (runner)
                return await runner(claimed, kubesJob);

            const stream = await this.kubes.job.stream(FORGE, kubesJob, Forge.Runtime.COMMAND);

            return await this.handleStream(stream, claimed);
        }
        finally {
            clearInterval(heartbeats);

            if (kubesJob)
                await this.kubes.job.delete(FORGE, kubesJob);
        }
    }



    // One line each way: the runtime says it's ready, gets the Run request, prints its log, then answers once. Its
    // stdin closed, it exits.
    private async handleStream(stream: ExecStream, claimed: Forge.Job.Claim): Promise<Outcome> {

        const { job, recipe, token, lastJob } = claimed;

        for await (const line of stream.lines) {
            const message = Forge.Runtime.Run.Message.parse(JSON.parse(line));

            if (message.type === 'response') {
                stream.stdin.end();

                return { status: message.status, failure: message.failure };
            }

            if (message.type === 'error')
                return { status: 'failed', failure: { message: message.message } };

            if (message.event === 'log') {
                this.log.info(message.line, { job: job.rid });
                continue;
            }

            // ready: it gets the one request.
            const request = { type: 'request', id: RUN_REQUEST_ID, pattern: 'run', job, recipe, token, lastJob };

            stream.stdin.write(`${JSON.stringify(request)}\n`);
        }

        const exitCode = await stream.exited;

        return { status: 'failed', failure: { message: `The runtime exited with code ${exitCode} without answering` } };
    }



    // Not running any more: its build was canceled, or a failure canceled the job.
    private async renewLease(message: Forge.Queue.RunJob.Job, kubesJob: Kubes.Job | null): Promise<void> {

        const { jobRid, attempt } = message;

        const running = await this.forge.heartbeatJob(jobRid, attempt);

        if (!running && kubesJob) {
            this.log.info(`Stopping ${jobRid}: its build was canceled`);
            await this.kubes.job.delete(FORGE, kubesJob);
        }
    }
}



function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
