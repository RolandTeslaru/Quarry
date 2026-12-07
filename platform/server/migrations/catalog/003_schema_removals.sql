-- 003_schema_removals — a schema edit can take the schema away: from its version on, the files read as raw files
-- again. Without the flag a null schema means "unchanged", as on every other transaction.
ALTER TABLE catalog.transaction ADD COLUMN schema_removed boolean NOT NULL DEFAULT false;

ALTER TABLE catalog.transaction
    ADD CONSTRAINT transaction_schema_removed_check CHECK (NOT schema_removed OR schema IS NULL);
