GRANT USAGE ON SCHEMA constellation TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON constellation.constellation TO quarry_user, quarry_service;

CREATE POLICY service ON constellation.constellation FOR ALL TO quarry_service USING (true) WITH CHECK (true);
