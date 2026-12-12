GRANT USAGE ON SCHEMA catalog TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    catalog.dataset,
    catalog.branch,
    catalog.transaction,
    catalog.transaction_change
TO quarry_user, quarry_service;
GRANT SELECT, INSERT ON catalog.view TO quarry_user, quarry_service;

CREATE POLICY service ON catalog.dataset FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON catalog.branch FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON catalog.transaction FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON catalog.transaction_change FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON catalog.view FOR ALL TO quarry_service USING (true) WITH CHECK (true);
