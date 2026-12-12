-- 001_initial — the `durable` schema.
--
-- Durable queues' outbox, and durable events' listeners (docs/design/durable-queues.md).
--
-- Living document until launch: schema changes are edits to this file, not new
-- numbered migrations. Source of truth for the design: docs/design/durable-queues.md.

CREATE SCHEMA IF NOT EXISTS durable;

-- ── the outbox ───────────────────────────────────────────────────────────
--
-- One for the whole platform. A message is added in the same transaction as the change
-- that calls for it, relayed to Redis (sent_at), and deleted when the work is taken or
-- canceled (the ack). The sweep sends again what's unsent, or sent and not acked in time.

CREATE TABLE durable.outbox (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    queue_name  text NOT NULL,                  -- the durable queue's name: 'forge.run-job'
    job_id      text NOT NULL,                  -- BullMQ's job id: a second send of it is ignored
    payload     jsonb NOT NULL,                 -- the message, checked against the queue's job schema
    created_at  timestamptz NOT NULL DEFAULT now(),
    sent_at     timestamptz,                    -- last relayed; null = never
    sends       integer NOT NULL DEFAULT 0,     -- how often — one sent many times is missing its ack
    UNIQUE (queue_name, job_id)
);

CREATE INDEX outbox_unsent ON durable.outbox (queue_name, created_at) WHERE sent_at IS NULL;
CREATE INDEX outbox_sent   ON durable.outbox (queue_name, sent_at)    WHERE sent_at IS NOT NULL;

-- The ack — callable from user transactions too (a user cancels a build), which may only append otherwise.
CREATE FUNCTION durable.ack_outbox(p_queue_name text, p_job_ids text[]) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
    DELETE FROM durable.outbox WHERE queue_name = p_queue_name AND job_id = ANY (p_job_ids)
$$;

-- ── durable events' listeners ────────────────────────────────────────────
--
-- Who listens to what: each row is declared by the listener's own migration. Publishing an event
-- adds one outbox message per row of its topic, in the publisher's transaction; each listener's
-- durable queue takes its own and acks it. An event published before a listener's row existed
-- never reaches it.

CREATE TABLE durable.event_listener (
    topic       text NOT NULL,                  -- the event's: 'forge:job:succeeded'
    queue_name  text NOT NULL,                  -- the listener's durable queue: '<listener service>.<name>'
    PRIMARY KEY (topic, queue_name)
);

-- The publish — from user transactions too, which may only append to the outbox and never read who listens.
-- Again with the same event id: nothing, for a listener that hasn't acked it yet.
CREATE FUNCTION durable.publish_event(p_topic text, p_event_id text, p_payload jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
    INSERT INTO durable.outbox (queue_name, job_id, payload)
    SELECT queue_name, p_event_id, p_payload FROM durable.event_listener WHERE topic = p_topic
    ON CONFLICT (queue_name, job_id) DO NOTHING
$$;
