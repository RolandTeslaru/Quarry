CREATE SCHEMA IF NOT EXISTS constellation;

CREATE DOMAIN constellation.constellation_rid AS foundations.rid
    CHECK (VALUE LIKE 'ri.constellation.main.constellation.%');

CREATE TABLE constellation.constellation (
    rid  constellation.constellation_rid PRIMARY KEY,
    type text NOT NULL DEFAULT 'constellation' CHECK (type = 'constellation'),
    FOREIGN KEY (rid, type) REFERENCES library.resource (rid, type) ON DELETE RESTRICT
);

ALTER TABLE constellation.constellation ENABLE ROW LEVEL SECURITY;

CREATE POLICY read ON constellation.constellation FOR SELECT TO quarry_user
    USING (gatekeeper.can(rid, 'read'));

CREATE POLICY create_ ON constellation.constellation FOR INSERT TO quarry_user
    WITH CHECK (gatekeeper.can(rid, 'write'));

SELECT foundations.create_service_roles('constellation', ARRAY['constellation']);
