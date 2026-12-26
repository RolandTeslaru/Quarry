-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY discover ON mediasets.mediaset
    USING (rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON mediasets.item
    USING (mediaset_rid IN (SELECT gatekeeper.my_resources('read')));
