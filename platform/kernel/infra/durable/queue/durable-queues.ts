import { Injectable } from '@nestjs/common';
import { Durable, Foundations } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { QueueManager } from '../../queue';
import { Sweep } from '../../sweep';
import { EventListenerRepository } from '../event-listener/event-listener.repository';
import { OutboxRepository } from '../outbox/outbox.repository';
import type { OutboxDB } from '../outbox/outbox.db';

type Definition = Durable.Queue.Definition;

export const RELAY = Principal.SELF('durable-queue.relay');

/**
 * The durable queues' runtime (docs/design/durable-queues.md): which are registered,
 * and relaying their outbox messages to Redis — send, then mark. A send that fails
 * stays unsent; the sweep sends it next minute.
 */
@Injectable()
export class DurableQueues {

    private readonly log = System.log.withContext('DurableQueues');



    private readonly definitions = new Map<Foundations.Queue.Name, Definition>();



    constructor(
        private readonly outbox:         OutboxRepository,
        private readonly eventListeners: EventListenerRepository,
        private readonly queues:         QueueManager,
    ) {}



    public register(definition: Definition): void {

        const registered = this.definitions.get(definition.name);

        if (registered && registered !== definition)
            throw new Error(`Durable queue ${definition.name} registered twice, differently`);

        this.definitions.set(definition.name, definition);
    }



    public get(name: Foundations.Queue.Name): Definition | undefined {
        return this.definitions.get(name);
    }



    /** One queue's unsent messages — or, sweeping, its stale ones too. Returns how many were sent. */
    public async relay(principal: Principal.Service, definition: Definition, sweeping = false): Promise<number> {

        const staleSentMinutes = sweeping ? definition.staleSentMinutes : null;
        const messages         = await this.outbox.listToSend(principal, definition.name, staleSentMinutes);

        let sent = 0;

        for (const message of messages) {
            try {
                await this.send(principal, definition, message);
            }
            catch (error) {
                this.log.warning(`Couldn't send ${definition.name} messages — they stay in the outbox`, {
                    jobId: message.job_id,
                    error: error instanceof Error ? error.message : String(error),
                });

                return sent;                                    // Redis is down: so is every other send
            }

            sent++;
        }

        return sent;
    }



    /**
     * An event's unsent messages, every listener's — the publisher's, after its commit. Each listener's queue
     * follows from the event and its name, so the publisher needn't register them; their sweep is the listener's.
     */
    public async relayEvent(principal: Principal.Service, event: Durable.Event.Definition): Promise<number> {

        let sent = 0;

        for (const listener of await this.eventListeners.listByTopic(principal, event.topic)) {
            const definition = Durable.EventListener.define({
                event,
                queue: listener.queue_name,
            });

            sent += await this.relay(principal, definition);
        }

        return sent;
    }



    /** Every registered queue, stale messages included; the outbox's minute. */
    @Sweep(Durable.Sweep.Outbox.Definition)
    public async sweep(): Promise<Durable.Sweep.Outbox.Result> {

        let sent = 0;

        for (const definition of this.definitions.values())
            sent += await this.relay(RELAY, definition, true);

        for (const unknown of await this.outbox.listUnknownQueues(RELAY, [...this.definitions.keys()]))
            this.log.error(`${unknown.messages} outbox message(s) for ${unknown.queueName}, which no durable queue registers — left in place`);

        return { relayed: sent };
    }



    private async send(
        principal:  Principal.Service,
        definition: Definition,
        message:    OutboxDB.Message.Row,
    ): Promise<void> {

        const job = definition.queue.job.parse(message.payload);

        await this.queues.add(definition.queue, job, { jobId: message.job_id });

        const marked = await this.outbox.markSent(principal, message.id);

        if (marked && marked.sends >= Durable.Queue.SUSPICIOUS_SENDS && marked.sends % Durable.Queue.SUSPICIOUS_SENDS === 0)
            this.log.warning(`${definition.name} ${message.job_id} has been sent ${marked.sends} times — is its ack missing?`);
    }
}
