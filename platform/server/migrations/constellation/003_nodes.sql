ALTER TABLE constellation.constellation
    ADD COLUMN nodes jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE POLICY save ON constellation.constellation FOR UPDATE TO quarry_user
    USING (gatekeeper.can(rid, 'write'))
    WITH CHECK (gatekeeper.can(rid, 'write'));
