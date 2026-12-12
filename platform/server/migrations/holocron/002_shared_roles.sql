GRANT USAGE ON SCHEMA holocron TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    holocron.edit_counter,
    holocron.edit_queue,
    holocron.pipeline,
    holocron.generation
TO quarry_user, quarry_service;

CREATE POLICY service ON holocron.edit_counter FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON holocron.edit_queue FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON holocron.pipeline FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON holocron.generation FOR ALL TO quarry_service USING (true) WITH CHECK (true);
