GRANT USAGE ON SCHEMA library TO quarry_user, quarry_service;
GRANT SELECT ON library.resource_type, library.resource_ancestor TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE ON library.resource TO quarry_user, quarry_service;
GRANT DELETE ON library.resource TO quarry_service;
GRANT SELECT, INSERT, DELETE ON library.lineage_edge TO quarry_user, quarry_service;

CREATE POLICY service ON library.resource FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON library.resource_ancestor FOR SELECT TO quarry_service USING (true);
CREATE POLICY service ON library.lineage_edge FOR ALL TO quarry_service USING (true) WITH CHECK (true);
