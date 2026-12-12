GRANT USAGE ON SCHEMA gatekeeper TO quarry_user, quarry_service;
GRANT SELECT ON gatekeeper.role TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON gatekeeper.role_grant TO quarry_user, quarry_service;

CREATE POLICY service ON gatekeeper.role_grant FOR ALL TO quarry_service USING (true) WITH CHECK (true);
