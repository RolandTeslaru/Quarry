GRANT USAGE ON SCHEMA ontology TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    ontology.ontology,
    ontology.object_type,
    ontology.link_type,
    ontology.action_type,
    ontology.action_type_object_type
TO quarry_user, quarry_service;

CREATE POLICY service ON ontology.ontology FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON ontology.object_type FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON ontology.link_type FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON ontology.action_type FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON ontology.action_type_object_type FOR ALL TO quarry_service USING (true) WITH CHECK (true);
