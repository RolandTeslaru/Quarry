import type { Durable } from '@quarry/shared/domain';
import { afterCommit } from '@quarry/platform-kernel/db/transactional';
import { RELAY, type DurableQueues } from '../queue/durable-queues';
import type { OutboxRepository } from '../outbox/outbox.repository';

export class DurableEventHandle<E extends Durable.Event.Definition> {

    constructor(
        public readonly definition:     E,
        private readonly outbox:        OutboxRepository,
        private readonly durableQueues: DurableQueues,
    ) {}



    public async publish(events: { payload: Durable.Event.InputOf<E>; eventId: string }[]): Promise<void> {

        const messages = events.map(({ payload, eventId }) => ({
            payload: this.definition.payload.parse(payload),
            jobId:   eventId,
        }));

        await this.outbox.publish(this.definition.topic, messages);

        afterCommit(RELAY, `event:${this.definition.topic}`, principal =>
            this.durableQueues.relayEvent(principal, this.definition),
        );
    }
}
