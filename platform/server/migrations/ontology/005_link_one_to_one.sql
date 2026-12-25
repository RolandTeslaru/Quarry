-- The backing decides whether a side leads to one object or many. Only a foreign key's one-to-one is a choice, kept with it.
UPDATE ontology.link_type SET
    sides   = jsonb_build_object('from', (sides -> 'from') - 'cardinality', 'to', (sides -> 'to') - 'cardinality'),
    backing = CASE backing ->> 'kind'
        WHEN 'foreign-key' THEN backing || jsonb_build_object(
            'oneToOne',
            sides #>> '{from,cardinality}' = 'one' AND sides #>> '{to,cardinality}' = 'one'
        )
        ELSE backing
    END;
