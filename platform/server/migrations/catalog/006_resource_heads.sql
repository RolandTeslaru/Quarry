-- The target becomes a Library resource. Drop dependent policies and keys only while widening its RID type.
DROP POLICY discover ON catalog.branch;
DROP POLICY create_ ON catalog.branch;
DROP POLICY change ON catalog.branch;
DROP POLICY read ON catalog.transaction;
DROP POLICY open ON catalog.transaction;
DROP POLICY finish ON catalog.transaction;

ALTER TABLE catalog.view DROP CONSTRAINT view_transaction_rid_dataset_rid_branch_sequence_fkey;
ALTER TABLE catalog.transaction DROP CONSTRAINT transaction_dataset_rid_branch_fkey;
ALTER TABLE catalog.branch DROP CONSTRAINT branch_dataset_rid_fkey;

ALTER TABLE catalog.branch RENAME TO head;
ALTER TABLE catalog.head RENAME COLUMN dataset_rid TO target_rid;
ALTER TABLE catalog.head RENAME COLUMN name TO branch;
ALTER TABLE catalog.head ALTER COLUMN target_rid TYPE foundations.rid;
ALTER TABLE catalog.head ADD FOREIGN KEY (target_rid) REFERENCES library.resource (rid) ON DELETE CASCADE;

ALTER TABLE catalog.transaction RENAME COLUMN dataset_rid TO target_rid;
ALTER TABLE catalog.transaction ALTER COLUMN target_rid TYPE foundations.rid;
ALTER TABLE catalog.transaction ADD FOREIGN KEY (target_rid, branch)
    REFERENCES catalog.head (target_rid, branch) ON DELETE CASCADE;

ALTER TABLE catalog.view ADD FOREIGN KEY (transaction_rid, dataset_rid, branch, sequence)
    REFERENCES catalog.transaction (rid, target_rid, branch, sequence) ON DELETE CASCADE;

-- Removing row_count also drops the old check on remove operations.
ALTER TABLE catalog.transaction_change DROP COLUMN row_count;
ALTER TABLE catalog.transaction_change ADD CONSTRAINT remove_has_no_file
    CHECK ((op = 'remove') = (format IS NULL AND key IS NULL AND bytes IS NULL));

ALTER FUNCTION catalog.dataset_of(text) RENAME TO target_of;
CREATE OR REPLACE FUNCTION catalog.target_of(p_transaction text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT target_rid FROM catalog.transaction WHERE rid = p_transaction
$$;

CREATE POLICY discover ON catalog.head FOR SELECT TO quarry_user USING (gatekeeper.can(target_rid, 'discover'));
CREATE POLICY create_ ON catalog.head FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(target_rid, 'write'));
CREATE POLICY change ON catalog.head FOR UPDATE TO quarry_user
    USING (gatekeeper.can(target_rid, 'write')) WITH CHECK (gatekeeper.can(target_rid, 'write'));

CREATE POLICY read ON catalog.transaction FOR SELECT TO quarry_user USING (gatekeeper.can(target_rid, 'read'));
CREATE POLICY open ON catalog.transaction FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(target_rid, 'write'));
CREATE POLICY finish ON catalog.transaction FOR UPDATE TO quarry_user
    USING (gatekeeper.can(target_rid, 'write')) WITH CHECK (gatekeeper.can(target_rid, 'write'));
