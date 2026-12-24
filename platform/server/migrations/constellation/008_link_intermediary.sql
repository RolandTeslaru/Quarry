-- A saved link keeps its intermediary object, and the end it takes, together (Ontology.Link).
UPDATE constellation.constellation SET
    links = (
        SELECT coalesce(jsonb_agg(
            CASE WHEN link ? 'via'
                THEN (link - 'via' - 'viaSide') || jsonb_build_object(
                    'intermediary',
                    jsonb_strip_nulls(jsonb_build_object('object', link -> 'via', 'side', link -> 'viaSide'))
                )
                ELSE link
            END
            ORDER BY position
        ), '[]'::jsonb)
        FROM jsonb_array_elements(links) WITH ORDINALITY AS saved(link, position)
    );
