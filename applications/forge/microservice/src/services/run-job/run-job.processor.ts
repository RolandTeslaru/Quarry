import { Processor } from '@nestjs/bullmq';
import { Forge, Kubes, Stdio } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { KubesService, type ExecStream } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';
import { ForgeService } from '../forge/forge.service';

/** Who keeps jobs' pods. */
const FORGE = Principal.SELF('forge');

/** How often a running job's lease is renewed. */
const HEARTBEAT_INTERVAL_MS = 10_000;

/** The one request a job's runtime gets. */
const RUN_REQUEST_ID = 1;

type Outcome = Stdio.Payload<Forge.Runtime.Run.Response>;



// Takes jobs from `forge.run-job` — as many at once as the server has job slots (FORGE_JOB_SLOTS) — and runs each
// attempt in a Kubes job from its runtime's image (docs/design/forge-runtimes.md). The runtime does the work, opening
// and committing its outputs itself; here it's only started, talked to and reported. Its lease is renewed meanwhile,
// and its pod deleted once the answer says stop.
//
//   handle        claims it (queued → running, with its recipe and the runtime's token), runs it, finishes it;
//                 `skipped` if it isn't waiting to be claimed, or was canceled while it ran
//   runJob        its pod, and the runtime's answer
//   handleStream  the stdio conversation: ready, the Run request, its log, its response
@Processor(Forge.Queue.RunJob.Definition.name, { concurrency: Env.JOB_SLOTS })
export class RunJobProcessor extends JobProcessor<typeof Forge.Queue.RunJob.Definition> {

    protected readonly definition = Forge.Queue.RunJob.Definition;

    private readonly log = System.log.withContext('RunJob');

    constructor(
        private readonly forge: ForgeService,
        private readonly kubes: KubesService,
    ) {
        super();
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

        let pod: Kubes.Job | null = null;

        const heartbeats = setInterval(() => void this.renewLease(message, pod), HEARTBEAT_INTERVAL_MS);

        try {
            const spec = Forge.Runtime.getJobSpec(claimed.recipe, Env.RUNTIME_TAG, Env.JOB_SERVER_URL);

            pod = await this.kubes.job.create(FORGE, spec);

            const stream = await this.kubes.job.stream(FORGE, pod, Forge.Runtime.COMMAND);

            return await this.handleStream(stream, claimed);
        }
        finally {
            clearInterval(heartbeats);

            if (pod)
                await this.kubes.job.delete(FORGE, pod);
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
    private async renewLease(message: Forge.Queue.RunJob.Job, pod: Kubes.Job | null): Promise<void> {

        const { jobRid, attempt } = message;

        const running = await this.forge.heartbeatJob(jobRid, attempt);

        if (!running && pod) {
            this.log.info(`Stopping ${jobRid}: its build was canceled`);
            await this.kubes.job.delete(FORGE, pod);
        }
    }
}



function getMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
