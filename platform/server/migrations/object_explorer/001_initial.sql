CREATE SCHEMA IF NOT EXISTS object_explorer;

CREATE DOMAIN object_explorer.exploration_rid AS foundations.rid
    CHECK (VALUE LIKE 'ri.object-explorer.main.object-exploration.%');

CREATE TABLE object_explorer.exploration (
    rid  object_explorer.exploration_rid PRIMARY KEY,
    type text NOT NULL DEFAULT 'object-exploration' CHECK (type = 'object-exploration'),
    FOREIGN KEY (rid, type) REFERENCES library.resource (rid, type) ON DELETE RESTRICT
);

ALTER TABLE object_explorer.exploration ENABLE ROW LEVEL SECURITY;

CREATE POLICY read ON object_explorer.exploration FOR SELECT TO quarry_user
    USING (gatekeeper.can(rid, 'read'));

CREATE POLICY create_ ON object_explorer.exploration FOR INSERT TO quarry_user
    WITH CHECK (gatekeeper.can(rid, 'write'));

SELECT foundations.create_service_roles('object_explorer', ARRAY['object-exploration']);
