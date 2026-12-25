-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY discover ON mediasets.mediaset
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON mediasets.item
    USING ((SELECT gatekeeper.i_am_admin()) OR mediaset_rid IN (SELECT gatekeeper.my_resources('read')));
