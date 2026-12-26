-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY discover ON data_connection.source
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON data_connection.sync
    USING ((SELECT gatekeeper.i_am_admin()) OR source_rid IN (SELECT gatekeeper.my_resources('discover')));
