import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { type Durable, Holocron } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { PipelineService } from '../services/pipeline/pipeline.service';

const Listener = Holocron.EventListener.BuildCanceled;

const ACKER = Principal.SELF('holocron.build-canceled');


// Forge's canceled builds, in the server: a pipeline's latest run canceled, so its pipeline failed. A build of an
// older run, or no pipeline's: nothing. Acked once handled, like JobFailed.
@Processor(Listener.name, { concurrency: 2 })
export class BuildCanceledProcessor extends JobProcessor<typeof Listener.queue> {

    protected readonly definition = Listener.queue;

    public constructor(
        private readonly pipeline: PipelineService,
        private readonly outbox:   OutboxRepository,
    ) {
        super();
    }



    protected async handle(event: Durable.Event.PayloadOf<typeof Listener.event>, raw: Job): Promise<Record<string, never>> {

        await this.pipeline.setCanceled(event.buildRid);
        await this.outbox.ackAlone(ACKER, Listener.name, [String(raw.id)]);

        return {};
    }
}
