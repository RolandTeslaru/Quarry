-- Existing types were initialized synchronously before their creation returned.
ALTER TABLE ontology.object_type
    ADD COLUMN initialization text NOT NULL DEFAULT 'initialized'
        CHECK (initialization IN ('pending', 'initialized', 'failed')),
    ADD COLUMN initialization_error text;

ALTER TABLE ontology.object_type ALTER COLUMN initialization SET DEFAULT 'pending';
