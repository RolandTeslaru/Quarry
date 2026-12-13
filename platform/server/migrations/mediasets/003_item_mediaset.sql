ALTER TABLE mediasets.item ADD COLUMN mediaset_rid mediasets.mediaset_rid;

UPDATE mediasets.item AS i
   SET mediaset_rid = t.target_rid
  FROM catalog.transaction AS t
 WHERE t.rid = i.transaction_rid;

ALTER TABLE mediasets.item
    ALTER COLUMN mediaset_rid SET NOT NULL,
    ADD FOREIGN KEY (mediaset_rid)
        REFERENCES mediasets.mediaset (rid) ON DELETE CASCADE,
    ADD CONSTRAINT item_transaction_target FOREIGN KEY (transaction_rid, mediaset_rid)
        REFERENCES catalog.transaction (rid, target_rid) ON DELETE CASCADE;

CREATE INDEX item_history ON mediasets.item (mediaset_rid, logical_path);

ALTER POLICY read ON mediasets.item USING (gatekeeper.can(mediaset_rid, 'read'));
ALTER POLICY add ON mediasets.item WITH CHECK (gatekeeper.can(mediaset_rid, 'write'));
