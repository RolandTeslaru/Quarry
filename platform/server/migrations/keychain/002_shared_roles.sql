GRANT USAGE ON SCHEMA keychain TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE ON keychain.credential TO quarry_user, quarry_service;
GRANT DELETE ON keychain.credential TO quarry_service;

CREATE POLICY service ON keychain.credential FOR ALL TO quarry_service USING (true) WITH CHECK (true);
