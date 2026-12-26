-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY read ON ontology.object_type
    USING (rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology.link_type
    USING (rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology.action_type
    USING (rid IN (SELECT gatekeeper.my_resources('read')));

ALTER POLICY read ON ontology.action_type_object_type
    USING (action_type_rid IN (SELECT gatekeeper.my_resources('read')));
