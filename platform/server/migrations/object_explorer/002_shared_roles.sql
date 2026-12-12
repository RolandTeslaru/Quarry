GRANT USAGE ON SCHEMA object_explorer TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON object_explorer.exploration TO quarry_user, quarry_service;

CREATE POLICY service ON object_explorer.exploration FOR ALL TO quarry_service USING (true) WITH CHECK (true);
