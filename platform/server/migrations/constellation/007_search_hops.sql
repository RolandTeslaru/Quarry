-- A saved search's steps name the hops they can take (Ontology.Wayfinder.Hop).
-- A quote inside a text value is escaped, so this only matches the key itself.
UPDATE constellation.constellation SET
    searches = replace(searches::text, '"relations": ', '"hops": ')::jsonb;
