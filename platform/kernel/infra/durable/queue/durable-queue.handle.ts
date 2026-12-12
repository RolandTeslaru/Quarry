import type { Durable, Foundations } from '@quarry/shared/domain';
import { afterCommit } from '@quarry/platform-kernel/db/transactional';
import type { OutboxRepository } from '../outbox/outbox.repository';
import { RELAY, type DurableQueues } from './durable-queues';

export class DurableQueueHandle<Q extends Foundations.Queue.Definition> {

    constructor(
        public readonly definition:     Durable.Queue.Definition<Q>,
        private readonly outbox:        OutboxRepository,
        private readonly durableQueues: DurableQueues,
    ) {}



    public async add(messages: { message: Foundations.Queue.InputOf<Q>; jobId: string }[]): Promise<void> {

        const entries = messages.map(({ message, jobId }) => ({
            payload: this.definition.queue.job.parse(message),
            jobId,
        }));

        await this.outbox.add(this.definition.name, entries);

        afterCommit(RELAY, `queue:${this.definition.name}`, principal =>
            this.durableQueues.relay(principal, this.definition),
        );
    }



    public async ack(jobIds: string[]): Promise<void> {
        await this.outbox.ack(this.definition.name, jobIds);
    }
}
