DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'quarry_user') THEN
        CREATE ROLE quarry_user NOLOGIN;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'quarry_service') THEN
        CREATE ROLE quarry_service NOLOGIN;
    END IF;
END $$;

GRANT quarry_user, quarry_service TO CURRENT_USER;
GRANT USAGE ON SCHEMA foundations TO quarry_user, quarry_service;

-- Existing installations share their old roles with other databases in the cluster.
DROP FUNCTION IF EXISTS foundations.create_service_roles(text, text[]);
