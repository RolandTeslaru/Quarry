-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY discover ON catalog.head
    USING (target_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON catalog.transaction
    USING (target_rid IN (SELECT gatekeeper.my_resources('read')));
