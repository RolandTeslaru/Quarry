-- 004_views — a dataset's schema, out of its transactions. A view says "from transaction n on, read the dataset with
-- this schema" (null: as raw files), until a later view on the branch replaces it. Transactions keep only file changes.
--
-- Reading version n: its files by replaying transactions (as before), its schema from the newest view at or before n.

CREATE DOMAIN catalog.view_rid AS foundations.rid CHECK (VALUE LIKE 'ri.catalog.main.view.%');

-- A version's number and its transaction's RID, so a view can name both and be held to their agreeing.
ALTER TABLE catalog.transaction ADD CONSTRAINT transaction_version UNIQUE (rid, dataset_rid, branch, sequence);

CREATE TABLE catalog.view (
    rid              catalog.view_rid PRIMARY KEY,
    dataset_rid      catalog.dataset_rid NOT NULL,
    branch           text NOT NULL,
    transaction_rid  catalog.transaction_rid NOT NULL,
    sequence         bigint NOT NULL,                             -- the version it holds from
    schema           jsonb,                                       -- Catalog.TabularSchema; NULL = raw files
    origin           text NOT NULL CHECK (origin IN ('applied', 'detected')),   -- by a person, or from new files at a commit
    set_by           identity.user_rid REFERENCES identity.user(rid),          -- NULL = service principal
    set_at           timestamptz NOT NULL DEFAULT now(),

    -- Only a committed transaction has a sequence: a view can't hold from an open or aborted one.
    FOREIGN KEY (transaction_rid, dataset_rid, branch, sequence)
        REFERENCES catalog.transaction (rid, dataset_rid, branch, sequence) ON DELETE CASCADE
);

-- The view in force at version n: the newest at or before it; two at one version, the later one.
CREATE INDEX view_in_force ON catalog.view (dataset_rid, branch, sequence DESC, set_at DESC);


-- ── backfill: each committed schema change becomes a view, so every version reads as it did ──────────────────────

INSERT INTO catalog.view (rid, dataset_rid, branch, transaction_rid, sequence, schema, origin, set_by, set_at)
SELECT 'ri.catalog.main.view.' || gen_random_uuid(),
       t.dataset_rid, t.branch, t.rid, t.sequence,
       t.schema,
       CASE WHEN t.provenance->>'type' = 'user-schema-edit' THEN 'applied' ELSE 'detected' END,
       t.started_by,
       t.finished_at
  FROM catalog.transaction t
 WHERE t.status = 'committed'
   AND (
           -- a schema set, by a person or by the files a commit brought
           t.schema IS NOT NULL
           -- a schema removed (003)
        OR t.schema_removed
           -- a snapshot of raw files after a schema: until now it reset the schema, so it must still read as raw
        OR (t.type = 'snapshot' AND EXISTS (
               SELECT 1
                 FROM catalog.transaction earlier
                WHERE earlier.dataset_rid = t.dataset_rid
                  AND earlier.branch      = t.branch
                  AND earlier.status      = 'committed'
                  AND earlier.sequence    < t.sequence
                  AND earlier.schema IS NOT NULL
           ))
       );


-- ── transactions keep only their files ───────────────────────────────────────────────────────────────────────────

ALTER TABLE catalog.transaction DROP COLUMN schema_removed;   -- drops transaction_schema_removed_check with it
ALTER TABLE catalog.transaction DROP COLUMN schema;


-- ── row-level security and grants (a table after 001: create_service_roles didn't see it) ───────────────────────
-- A view is part of the dataset's contents (read); setting one is write on the dataset. Views are never changed or
-- deleted, only added: the dataset's purge deletes them with it.

ALTER TABLE catalog.view ENABLE ROW LEVEL SECURITY;
CREATE POLICY read ON catalog.view FOR SELECT TO quarry_user USING (gatekeeper.can(dataset_rid, 'read'));
CREATE POLICY set_ ON catalog.view FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(dataset_rid, 'write'));

GRANT SELECT, INSERT ON catalog.view TO catalog_service, catalog_user;
