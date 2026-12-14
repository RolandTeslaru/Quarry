# Durable queues and events

A database transaction and a Redis send cannot commit together. Quarry records the work in PostgreSQL
alongside the change that requires it, then delivers it to BullMQ. The relevant tables are
[durable.outbox and durable.event_listener](../../platform/server/migrations/durable/001_initial.sql).

## 1. One consumer or several

| Use | Example | What gets written |
| --- | --- | --- |
| [Durable queue](../../platform/kernel/infra/durable/queue/durable-queue.handle.ts) | Run one attempt of a Forge job | A message for one named queue |
| [Durable event](../../platform/kernel/infra/durable/event/durable-event.handle.ts) | A new dataset version is committed | One message for each registered listener of the topic |
| [Realtime](realtime.md) | Report the current state of a job to an open page | A Redis pub/sub message with no outbox entry |

The queue definition belongs to the domain. The [kernel module](../../platform/kernel/infra/durable/durable.module.ts)
registers handles and shares the outbox and relay. Event listeners declare the topic and destination
queue in migrations. A listener added later does not receive events published before registration.

## 2. Transaction boundaries

[OutboxRepository](../../platform/kernel/infra/durable/outbox/outbox.repository.ts) requires an existing
transaction for `add`, `publish` and `ack`. The unique key is `(queue_name, job_id)`. The same event ID
can therefore reach several consumers, each of which acknowledges its own copy.

The handle registers an [after-commit callback](../../platform/kernel/db/transactional/callbacks.ts).
Rolling back the producer also rolls back the messages. Rolling back a nested attempt discards its
commit callbacks. See [scheduled builds](service-transactions.md) for a savepoint example.

## Automatic relay

[DurableQueues](../../platform/kernel/infra/durable/queue/durable-queues.ts) reads unsent messages,
validates the stored payload with the queue schema and adds it to BullMQ using the recorded job ID.
It marks the row sent after delivery. A failed send leaves work for the outbox sweep. The sweep also
considers sent messages past the queue's configured stale interval.

Sending and acknowledging are distinct. Acknowledgement removes the outbox row. A consumer can join
the state change and acknowledgement in one database transaction. A listener completing work across
several operations can use `ackAlone` after handling the event. Delivery can repeat. The consumer's
domain state determines whether the work can still proceed.

## 3. Follow a dataset update

1. [Datasets](../../applications/datasets/microservice/src/dataset.service.ts) commits output changes
   and publishes `Dataset.DurableEvent.DatasetUpdated` with the transaction RID as event ID.
2. The [contract](../../libraries/shared/domain/Dataset/durable-event.ts) keeps the topic
   `catalog:dataset:updated`. Consumers read `transaction.targetRid` and `transaction.branch`.
3. [Forge schedules](../../libraries/shared/domain/Forge/EventListener.ts) and
   [Holocron](../../applications/ontology/microservice/src/services/holocron/listeners/backing-dataset-updated.processor.ts)
   receive independent messages. The former evaluates event triggers. The latter finds object types
   backed by that dataset on `main` and starts indexing.

## 4. Investigating delayed work

Check the producer's commit, listener registration, queue name and message ID in that order. A row
without `sent_at` has not been marked delivered. Repeated sends can indicate a missing acknowledgement.
An absent row can mean the consumer already acknowledged it. Check the owning domain's state before
inferring an outcome from Redis alone.

See [queue cases](../../platform/server/test/infra/durable-queues.test.ts) and
[event cases](../../platform/server/test/infra/durable-events.test.ts).
