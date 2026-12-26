-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY read ON holocron.pipeline
    USING (object_type_rid IN (SELECT gatekeeper.my_resources('read')));
