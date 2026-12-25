-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY read ON ontology_storage.generation
    USING ((SELECT gatekeeper.i_am_admin()) OR resource_rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology_storage.edit_queue
    USING ((SELECT gatekeeper.i_am_admin()) OR object_type_rid IN (SELECT gatekeeper.my_resources('read')));
