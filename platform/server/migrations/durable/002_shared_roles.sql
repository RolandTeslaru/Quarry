GRANT USAGE ON SCHEMA durable TO quarry_user, quarry_service;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA durable TO quarry_user, quarry_service;
GRANT EXECUTE ON FUNCTION durable.ack_outbox(text, text[]) TO quarry_user, quarry_service;
GRANT EXECUTE ON FUNCTION durable.publish_event(text, text, jsonb) TO quarry_user, quarry_service;

-- ON CONFLICT needs the key columns. Only the relay reads payloads and marks messages sent.
GRANT INSERT ON durable.outbox TO quarry_user;
GRANT SELECT (queue_name, job_id) ON durable.outbox TO quarry_user;
GRANT SELECT, INSERT, UPDATE ON durable.outbox TO quarry_service;
GRANT SELECT ON durable.event_listener TO quarry_service;
