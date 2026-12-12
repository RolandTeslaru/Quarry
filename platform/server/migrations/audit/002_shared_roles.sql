GRANT USAGE ON SCHEMA audit TO quarry_user, quarry_service;
GRANT SELECT ON audit.access_event TO quarry_user, quarry_service;
GRANT INSERT ON audit.access_event TO quarry_service;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA audit TO quarry_service;

CREATE POLICY service_read ON audit.access_event FOR SELECT TO quarry_service USING (true);
CREATE POLICY service_record ON audit.access_event FOR INSERT TO quarry_service WITH CHECK (true);
