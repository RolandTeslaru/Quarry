-- 001_initial — Holocron's tabular index server (postgres-ontology-index): the `objects` schema holding the
-- generation tables, and the roles that create and load them. This schema, `tabular_index`, keeps only the
-- migrations' history.
--
-- A server for an index and nothing else: which generation is live, which one is open and whose lease it is, are
-- Holocron's, in the main database (holocron.generation, docs/design/holocron.md §5). A full reindex builds the next
-- generation of a type's table beside the live one; committing points holocron.generation at it and drops the old.
-- No row-level security: only the Ontology service has a login here.
--
-- Run by the Ontology service at boot, as the server's owner — never by the main server, which has no login
-- here. Living document until launch: schema changes are edits to this file, not new numbered migrations.

CREATE SCHEMA IF NOT EXISTS tabular_index;

-- The Ontology service's login (its password set at boot from HOLOCRON_TABULAR_INDEX_DATABASE_URL, in dev and
-- tests). CREATEROLE: it makes each indexing job's role, scoped to one table, and drops it after.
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
