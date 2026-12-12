GRANT USAGE ON SCHEMA code_workspace TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    code_workspace.workspace,
    code_workspace.check_run
TO quarry_user, quarry_service;

CREATE POLICY service ON code_workspace.workspace FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON code_workspace.check_run FOR ALL TO quarry_service USING (true) WITH CHECK (true);
