import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { type Durable, Holocron } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { PipelineService } from '../services/pipeline/pipeline.service';

const Listener = Holocron.EventListener.JobFailed;

const ACKER = Principal.SELF('holocron.job-failed');


// Forge's failed jobs, in the server: a job of a pipeline's latest run failed, so its pipeline did, with the job's
// message. A job of an older run, or of a build no pipeline runs: nothing. Acked once handled, like RecipeChanged.
@Processor(Listener.name, { concurrency: 2 })
export class JobFailedProcessor extends JobProcessor<typeof Listener.queue> {

    protected readonly definition = Listener.queue;

    public constructor(
        private readonly pipeline: PipelineService,
        private readonly outbox:   OutboxRepository,
    ) {
        super();
    }



    protected async handle(event: Durable.Event.PayloadOf<typeof Listener.event>, raw: Job): Promise<Record<string, never>> {

        await this.pipeline.setFailed(event.job);
        await this.outbox.ackAlone(ACKER, Listener.name, [String(raw.id)]);

        return {};
    }
}
