CREATE SCHEMA IF NOT EXISTS mediasets;

INSERT INTO library.resource_type (type, is_container, show_in_explorer)
VALUES ('mediaset', false, false);

CREATE DOMAIN mediasets.mediaset_rid AS foundations.rid CHECK (VALUE LIKE 'ri.mediasets.main.mediaset.%');
CREATE DOMAIN mediasets.item_rid AS foundations.rid CHECK (VALUE LIKE 'ri.mediasets.main.item.%');

CREATE TABLE mediasets.mediaset (
    rid             mediasets.mediaset_rid PRIMARY KEY,
    type            text NOT NULL DEFAULT 'mediaset' CHECK (type = 'mediaset'),
    schema_type     text NOT NULL,
    primary_format  text,
    FOREIGN KEY (rid, type) REFERENCES library.resource (rid, type) ON DELETE RESTRICT,
    CHECK ((schema_type = 'multimodal') = (primary_format IS NULL))
);

-- A replacement at the same path creates another item. Existing references keep the original file.
CREATE TABLE mediasets.item (
    rid              mediasets.item_rid PRIMARY KEY,
    transaction_rid  catalog.transaction_rid NOT NULL,
    logical_path     text NOT NULL,
    metadata         jsonb NOT NULL,
    UNIQUE (transaction_rid, logical_path),
    FOREIGN KEY (transaction_rid, logical_path)
        REFERENCES catalog.transaction_change (transaction_rid, logical_path) ON DELETE CASCADE
);

ALTER TABLE mediasets.mediaset ENABLE ROW LEVEL SECURITY;
ALTER TABLE mediasets.item ENABLE ROW LEVEL SECURITY;

CREATE POLICY discover ON mediasets.mediaset FOR SELECT TO quarry_user USING (gatekeeper.can(rid, 'discover'));
CREATE POLICY create_ ON mediasets.mediaset FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(rid, 'write'));
CREATE POLICY read ON mediasets.item FOR SELECT TO quarry_user
    USING (gatekeeper.can(catalog.target_of(transaction_rid), 'read'));
CREATE POLICY add ON mediasets.item FOR INSERT TO quarry_user
    WITH CHECK (gatekeeper.can(catalog.target_of(transaction_rid), 'write'));

CREATE POLICY service ON mediasets.mediaset FOR ALL TO quarry_service USING (true) WITH CHECK (true);
CREATE POLICY service ON mediasets.item FOR ALL TO quarry_service USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA mediasets TO quarry_user, quarry_service;
GRANT SELECT, INSERT ON mediasets.mediaset, mediasets.item TO quarry_user, quarry_service;
GRANT DELETE ON mediasets.mediaset TO quarry_service;
