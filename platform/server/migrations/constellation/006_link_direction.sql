-- Saved links run from one object to another (ontology/004_link_direction.sql), and saved searches name those sides.
UPDATE constellation.constellation SET
    links = (
        SELECT coalesce(jsonb_agg(
            (link - 'a' - 'b' - 'fromVia')
                || jsonb_build_object('from', link -> 'a', 'to', link -> 'b')
                || CASE link ->> 'fromVia'
                    WHEN 'a' THEN '{"viaSide": "from"}'::jsonb
                    WHEN 'b' THEN '{"viaSide": "to"}'::jsonb
                    ELSE '{}'::jsonb
                END
            ORDER BY position
        ), '[]'::jsonb)
        FROM jsonb_array_elements(links) WITH ORDINALITY AS saved(link, position)
    ),
    -- A quote inside a text value is escaped, so this only matches the key itself.
    searches = replace(replace(searches::text, '"side": "a"', '"side": "from"'), '"side": "b"', '"side": "to"')::jsonb;
