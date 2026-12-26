-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY discover ON forge.recipe
    USING (producer_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON forge.current_recipe
    USING (resource_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON forge.output_lock
    USING (resource_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON forge.schedule
    USING (rid IN (SELECT gatekeeper.my_resources('read')));
