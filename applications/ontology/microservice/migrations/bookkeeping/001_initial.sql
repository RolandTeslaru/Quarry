-- 001_initial — Holocron's tabular index server (postgres-ontology-index): the `objects` schema holding the
-- generation tables, and the `bookkeeping` schema saying which one is live.
--
-- A full reindex builds the next generation of a type's table beside the live one, then swaps
-- (docs/design/ontology-indexer.md). The pointer lives beside the tables it points at, so moving it and dropping
-- the old table is one local transaction. No row-level security: only the Ontology service has a login here.
--
-- Run by the Ontology service at boot, as the server's owner — never by the main server, which has no login
-- here. Living document until launch: schema changes are edits to this file, not new numbered migrations.

CREATE SCHEMA IF NOT EXISTS bookkeeping;

-- The Ontology service's login (its password set at boot from HOLOCRON_TABULAR_INDEX_DATABASE_URL, in dev and
-- tests). CREATEROLE: it makes each indexing job's role, scoped to one table, and drops it after.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'holocron_service') THEN
        CREATE ROLE holocron_service NOLOGIN CREATEROLE;
    END IF;
END $$;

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

-- An indexed type's live generation on a (global) branch: which table holds it, what it was built from, and by
-- which job. A rebuild writes the next generation beside it; committing moves this row and drops the old table.
CREATE TABLE bookkeeping.index (
    resource_rid  text NOT NULL,                     -- the object type, or the link type with a join dataset
    branch        text NOT NULL,                     -- 'main' only, for now
    kind          text NOT NULL CHECK (kind IN ('tabular')),
    table_name    text NOT NULL UNIQUE,              -- in `objects`
    generation    integer NOT NULL CHECK (generation >= 1),
    source_dataset_rid text NOT NULL CHECK (source_dataset_rid LIKE 'ri.catalog.main.dataset.%'),   -- what it was loaded from
    source_sequence    integer NOT NULL CHECK (source_sequence >= 1),                              -- at this version
    job_rid       text NOT NULL CHECK (job_rid LIKE 'ri.forge.main.job.%'),
    committed_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (resource_rid, branch, kind)
);

GRANT USAGE ON SCHEMA bookkeeping TO holocron_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON bookkeeping.index TO holocron_service;
