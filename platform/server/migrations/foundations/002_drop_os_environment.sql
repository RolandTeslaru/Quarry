-- 002_drop_os_environment — OS Environment is gone (its environs run on Kubes, which keeps no table): its schema,
-- with its migration history, and its roles' grants and policies here (create_service_roles'). Here, as its own schema
-- can't drop itself. The roles themselves are the cluster's, shared with other databases (the tests'), so they stay,
-- holding nothing.

DROP SCHEMA IF EXISTS os_environment CASCADE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'os_environment_user') THEN
        DROP OWNED BY os_environment_user, os_environment_service;
    END IF;
END $$;
