-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY read ON ontology_storage.generation
    USING (resource_rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology_storage.edit_queue
    USING (object_type_rid IN (SELECT gatekeeper.my_resources('read')));
