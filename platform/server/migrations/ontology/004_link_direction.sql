-- A link type's sides are its from and its to: its links run from one to the other, and can be followed both ways.
ALTER TABLE ontology.link_type RENAME COLUMN a_object_type_rid TO from_object_type_rid;
ALTER TABLE ontology.link_type RENAME COLUMN b_object_type_rid TO to_object_type_rid;

ALTER TABLE ontology.link_type RENAME CONSTRAINT link_type_a_object_type_rid_fkey TO link_type_from_object_type_rid_fkey;
ALTER TABLE ontology.link_type RENAME CONSTRAINT link_type_b_object_type_rid_fkey TO link_type_to_object_type_rid_fkey;

ALTER INDEX ontology.link_type_a RENAME TO link_type_from;
ALTER INDEX ontology.link_type_b RENAME TO link_type_to;

UPDATE ontology.link_type SET
    sides   = jsonb_build_object('from', sides -> 'a', 'to', sides -> 'b'),
    backing = CASE backing ->> 'kind'
        WHEN 'foreign-key' THEN jsonb_set(
            backing,
            '{foreignKey,side}',
            CASE backing #>> '{foreignKey,side}' WHEN 'a' THEN '"from"'::jsonb ELSE '"to"'::jsonb END
        )
        WHEN 'dataset' THEN jsonb_set(
            backing,
            '{columns}',
            jsonb_build_object('from', backing #> '{columns,a}', 'to', backing #> '{columns,b}')
        )
        WHEN 'object' THEN jsonb_set(
            backing,
            '{foreignKeys}',
            jsonb_build_object('from', backing #> '{foreignKeys,a}', 'to', backing #> '{foreignKeys,b}')
        )
    END;
