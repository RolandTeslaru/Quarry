import { Processor } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { type Durable, Holocron } from '@quarry/shared/domain';
import { JobProcessor } from '@quarry/shared/server/queue';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { ObjectTypeIndexService } from '../services/object-type-index/object-type-index.service';

const Listener = Holocron.EventListener.ObjectTypeChanged;
const SERVICE  = Principal.SELF('holocron.object-type-changed');

@Processor(Listener.name)
export class ObjectTypeChangedProcessor extends JobProcessor<typeof Listener.queue> {

    protected readonly definition = Listener.queue;



    public constructor(
        private readonly objectTypes: ObjectTypeIndexService,
        private readonly outbox:      OutboxRepository,
    ) {
        super();
    }



    protected async handle(
        event: Durable.Event.PayloadOf<typeof Listener.event>,
        raw:   Job,
    ): Promise<Record<string, never>> {

        await this.objectTypes.updatePipeline(event.objectTypeRid, event.before);

        await this.outbox.ackAlone(SERVICE, Listener.name, [String(raw.id)]);

        return {};
    }
}
