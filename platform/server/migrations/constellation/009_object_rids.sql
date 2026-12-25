-- Objects are named by their RID (Ontology.Object.Rid), built from their type and primary key, on the canvas and in links.
CREATE FUNCTION pg_temp.object_rid(object jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT 'ri.ontology.main.object.' || right(object ->> 'objectTypeRid', 36) || ':' || (object ->> 'primaryKey')
$$;

UPDATE constellation.constellation SET
    nodes = (
        SELECT coalesce(jsonb_agg(
            (node - 'object') || jsonb_build_object('objectRid', pg_temp.object_rid(node -> 'object'))
            ORDER BY position
        ), '[]'::jsonb)
        FROM jsonb_array_elements(nodes) WITH ORDINALITY AS saved(node, position)
    ),
    links = (
        SELECT coalesce(jsonb_agg(
            link
                || jsonb_build_object('from', pg_temp.object_rid(link -> 'from'), 'to', pg_temp.object_rid(link -> 'to'))
                || CASE WHEN link ? 'intermediary'
                    THEN jsonb_build_object(
                        'intermediary',
                        (link -> 'intermediary') - 'object'
                            || jsonb_build_object('objectRid', pg_temp.object_rid(link #> '{intermediary,object}'))
                    )
                    ELSE '{}'::jsonb
                END
            ORDER BY position
        ), '[]'::jsonb)
        FROM jsonb_array_elements(links) WITH ORDINALITY AS saved(link, position)
    );

DROP FUNCTION pg_temp.object_rid(jsonb);
