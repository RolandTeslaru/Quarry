-- Ontology Storage owns the physical tables. Holocron tracks leases and live generations in the workspace database.

CREATE SCHEMA IF NOT EXISTS tabular_index;

-- CREATEROLE lets Storage issue a temporary login scoped to one table per load.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'holocron_service') THEN
        CREATE ROLE holocron_service NOLOGIN CREATEROLE;
    END IF;
END $$;

-- pg_signal_backend: an open that replaces a generation given up on ends its loader's sessions first, so a zombie
-- load can't hold the table's lock or write on (docs/design/holocron.md §5).
GRANT pg_signal_backend TO holocron_service;

-- Every indexing job's role is a member: it may look into `objects`, and gets INSERT on the one table it builds.
-- The service adds each job's role to it (ADMIN OPTION).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'holocron_job') THEN
        CREATE ROLE holocron_job NOLOGIN;
    END IF;
END $$;

GRANT holocron_job TO holocron_service WITH ADMIN OPTION, INHERIT FALSE, SET FALSE;

-- The generation tables, 'ot_<uuid>_g<n>' and 'lt_<uuid>_g<n>'. Owned by the service, which creates and drops them.
CREATE SCHEMA objects AUTHORIZATION holocron_service;
GRANT USAGE ON SCHEMA objects TO holocron_job;
