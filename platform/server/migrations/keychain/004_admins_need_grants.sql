-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY discover ON keychain.credential
    USING (rid IN (SELECT gatekeeper.my_resources('discover')));
