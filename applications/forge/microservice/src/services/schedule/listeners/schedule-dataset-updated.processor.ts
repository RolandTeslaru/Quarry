import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { type Durable, Forge } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { ScheduleService } from '../schedule.service';

const Listener = Forge.EventListener.ScheduleDatasetUpdated;

const SERVICE = Principal.SELF('forge.schedule-dataset-updated');


// Catalog's dataset updates, every one: the schedules that fire on one fire. Acked once handled; one that fails isn't,
// so the durable queues' sweep sends it again.
@Processor(Listener.name, { concurrency: 2 })
export class ScheduleDatasetUpdatedProcessor extends JobProcessor<typeof Listener.queue> {

    protected readonly definition = Listener.queue;

    constructor(
        private readonly schedules: ScheduleService,
        private readonly outbox:    OutboxRepository,
    ) {
        super();
    }



    protected async handle(event: Durable.Event.PayloadOf<typeof Listener.event>, raw: Job): Promise<Record<string, never>> {

        await this.schedules.fireOnUpdate(event.transaction);

        await this.outbox.ackAlone(SERVICE, Listener.name, [String(raw.id)]);

        return {};
    }
}
