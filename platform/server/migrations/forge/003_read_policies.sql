-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY discover ON forge.recipe
    USING ((SELECT gatekeeper.i_am_admin()) OR producer_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON forge.current_recipe
    USING ((SELECT gatekeeper.i_am_admin()) OR resource_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON forge.output_lock
    USING ((SELECT gatekeeper.i_am_admin()) OR resource_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON forge.schedule
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('read')));
