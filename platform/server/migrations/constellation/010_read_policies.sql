-- Reads ask once per statement for what the user can access, not once per row (gatekeeper/003_my_resources.sql).

ALTER POLICY read ON constellation.constellation
    USING ((SELECT gatekeeper.i_am_admin()) OR rid IN (SELECT gatekeeper.my_resources('read')));
