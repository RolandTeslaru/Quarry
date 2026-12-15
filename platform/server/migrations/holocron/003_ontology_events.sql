-- Changes for the same object type must not race its initial setup.
INSERT INTO durable.event_listener (topic, queue_name) VALUES
    ('ontology:object-type:created',                'holocron.object-type-changed'),
    ('ontology:object-type:replaced',               'holocron.object-type-changed'),
    ('ontology:object-type:initialization-retried', 'holocron.object-type-changed'),
    ('ontology:link-type:changed',                  'holocron.link-type-changed');
