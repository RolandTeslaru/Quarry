-- Resource-owned rows can reference a transaction and its target together.
ALTER TABLE catalog.transaction
    ADD CONSTRAINT transaction_target UNIQUE (rid, target_rid);
