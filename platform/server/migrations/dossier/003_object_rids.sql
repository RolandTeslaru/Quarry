-- An inserted object is named by its RID (Ontology.Object.Rid), built from its type and primary key.
CREATE FUNCTION pg_temp.name_objects(node jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
    IF node ->> 'type' = 'objectMention' THEN
        RETURN jsonb_set(node, '{attrs}', jsonb_build_object(
            'rid',
            'ri.ontology.main.object.' || right(node #>> '{attrs,objectTypeRid}', 36) || ':' || (node #>> '{attrs,primaryKey}')
        ));
    END IF;

    IF node ? 'content' THEN
        RETURN jsonb_set(node, '{content}', (
            SELECT coalesce(jsonb_agg(pg_temp.name_objects(child) ORDER BY position), '[]'::jsonb)
            FROM jsonb_array_elements(node -> 'content') WITH ORDINALITY AS children(child, position)
        ));
    END IF;

    RETURN node;
END
$$;

UPDATE dossier.dossier SET content = pg_temp.name_objects(content);

DROP FUNCTION pg_temp.name_objects(jsonb);
