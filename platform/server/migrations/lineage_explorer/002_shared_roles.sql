GRANT USAGE ON SCHEMA lineage_explorer TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON lineage_explorer.exploration TO quarry_user, quarry_service;

CREATE POLICY service ON lineage_explorer.exploration FOR ALL TO quarry_service USING (true) WITH CHECK (true);
