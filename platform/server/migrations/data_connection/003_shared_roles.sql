GRANT USAGE ON SCHEMA data_connection TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    data_connection.source,
    data_connection.sync
TO quarry_user, quarry_service;

CREATE POLICY service ON data_connection.source FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON data_connection.sync FOR ALL TO quarry_service USING (true) WITH CHECK (true);
