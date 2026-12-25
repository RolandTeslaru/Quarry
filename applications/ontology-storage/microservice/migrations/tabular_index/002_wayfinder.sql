CREATE EXTENSION IF NOT EXISTS pg_search;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wayfinder_reader') THEN
        CREATE ROLE wayfinder_reader NOLOGIN;
    END IF;
END $$;

GRANT wayfinder_reader TO holocron_service WITH INHERIT FALSE, SET TRUE;
GRANT USAGE ON SCHEMA objects, pdb TO wayfinder_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA objects TO wayfinder_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE holocron_service IN SCHEMA objects GRANT SELECT ON TABLES TO wayfinder_reader;
