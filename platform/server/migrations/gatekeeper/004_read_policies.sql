-- Reads ask once per statement for what the user can access, not once per row (003_my_resources.sql).

ALTER POLICY discover ON library.resource_ancestor
    USING ((SELECT gatekeeper.i_am_admin()) OR resource_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON library.lineage_edge
    USING ((SELECT gatekeeper.i_am_admin())
           OR (upstream_rid       IN (SELECT gatekeeper.my_resources('discover'))
               AND downstream_rid IN (SELECT gatekeeper.my_resources('discover'))));

ALTER POLICY declarer ON library.lineage_edge
    USING ((SELECT gatekeeper.i_am_admin()) OR declared_by_rid IN (SELECT gatekeeper.my_resources('write')));

ALTER POLICY read ON gatekeeper.role_grant
    USING ((SELECT gatekeeper.i_am_admin()) OR resource_rid IN (SELECT gatekeeper.my_resources('read')));
