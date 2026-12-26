-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY read ON ontology.object_type
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology.link_type
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology.action_type
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology.action_type_object_type
    USING ((SELECT gatekeeper.i_am_admin()) OR action_type_rid IN (SELECT gatekeeper.my_resources('read')));
