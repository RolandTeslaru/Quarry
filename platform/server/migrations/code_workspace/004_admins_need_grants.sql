-- Admins read only what they're granted, as everyone does (gatekeeper/005_admins_need_grants.sql).

ALTER POLICY discover ON code_workspace.workspace
    USING (rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY read ON code_workspace.check_run
    USING (workspace_rid IN (SELECT gatekeeper.my_resources('read')));
