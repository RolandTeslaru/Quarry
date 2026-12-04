-- 002_incremental_snapshots — an incremental base starts with a snapshot: it carries { column, cursor }, the appends
-- after it carry { cursor }. Updates and deletes never carry one.
ALTER TABLE catalog.transaction DROP CONSTRAINT transaction_check2;

ALTER TABLE catalog.transaction
    ADD CONSTRAINT transaction_incremental_check CHECK (incremental IS NULL OR type IN ('snapshot', 'append'));
