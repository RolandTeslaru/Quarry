GRANT USAGE ON SCHEMA forge TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    forge.recipe,
    forge.recipe_input,
    forge.recipe_output,
    forge.current_recipe,
    forge.schedule,
    forge.build,
    forge.job,
    forge.output_lock
TO quarry_user, quarry_service;

CREATE POLICY service ON forge.recipe FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.recipe_input FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.recipe_output FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.current_recipe FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.schedule FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.build FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.job FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON forge.output_lock FOR ALL TO quarry_service USING (true) WITH CHECK (true);
