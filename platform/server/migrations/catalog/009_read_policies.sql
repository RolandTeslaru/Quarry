-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY discover ON catalog.head
    USING ((SELECT gatekeeper.i_am_admin()) OR target_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON catalog.transaction
    USING ((SELECT gatekeeper.i_am_admin()) OR target_rid IN (SELECT gatekeeper.my_resources('read')));
