-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY discover ON data_connection.source
    USING (rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON data_connection.sync
    USING (source_rid IN (SELECT gatekeeper.my_resources('discover')));
