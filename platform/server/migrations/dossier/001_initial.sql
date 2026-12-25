CREATE SCHEMA IF NOT EXISTS dossier;

INSERT INTO library.resource_type (type, is_container, show_in_explorer)
VALUES ('dossier', false, true);

CREATE DOMAIN dossier.dossier_rid AS foundations.rid
    CHECK (VALUE LIKE 'ri.dossier.main.dossier.%');

CREATE TABLE dossier.dossier (
    rid     dossier.dossier_rid PRIMARY KEY,
    type    text NOT NULL DEFAULT 'dossier' CHECK (type = 'dossier'),
    content jsonb NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
    FOREIGN KEY (rid, type) REFERENCES library.resource (rid, type) ON DELETE RESTRICT
);

ALTER TABLE dossier.dossier ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA dossier TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON dossier.dossier TO quarry_user, quarry_service;

CREATE POLICY read ON dossier.dossier FOR SELECT TO quarry_user
    USING (gatekeeper.can(rid, 'read'));

CREATE POLICY create_ ON dossier.dossier FOR INSERT TO quarry_user
    WITH CHECK (gatekeeper.can(rid, 'write'));

CREATE POLICY save ON dossier.dossier FOR UPDATE TO quarry_user
    USING (gatekeeper.can(rid, 'write'))
    WITH CHECK (gatekeeper.can(rid, 'write'));

CREATE POLICY service ON dossier.dossier FOR ALL TO quarry_service USING (true) WITH CHECK (true);
