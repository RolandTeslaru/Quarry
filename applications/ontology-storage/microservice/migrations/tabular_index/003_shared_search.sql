SET LOCAL ROLE holocron_service;

CREATE TABLE objects.search (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    object_type_rid text   NOT NULL,
    generation      bigint NOT NULL,
    primary_key     text   NOT NULL,
    search_text     text   NOT NULL,
    fields          jsonb  NOT NULL,
    UNIQUE (object_type_rid, generation, primary_key)
);

GRANT SELECT ON objects.search TO wayfinder_reader;

-- The first column is the key. Keep text fields individually addressable for Advanced Search.
CREATE FUNCTION objects.search_document(data jsonb, columns text[])
RETURNS TABLE (primary_key text, search_text text, fields jsonb)
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT data ->> columns[1],
           string_agg(coalesce(data ->> name, ''), ' ' ORDER BY ordinal),
           jsonb_object_agg(name, data ->> name)
      FROM unnest(columns) WITH ORDINALITY AS fields(name, ordinal)
$$;

CREATE FUNCTION objects.sync_search() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    rid     text   := TG_ARGV[0];
    version bigint := TG_ARGV[1]::bigint;
    columns text[] := TG_ARGV[2]::text[];
BEGIN
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND
            (to_jsonb(OLD) ->> columns[1]) IS DISTINCT FROM (to_jsonb(NEW) ->> columns[1])) THEN
        DELETE FROM objects.search
         WHERE object_type_rid = rid AND generation = version AND primary_key = (to_jsonb(OLD) ->> columns[1]);
    END IF;

    IF TG_OP <> 'DELETE' THEN
        INSERT INTO objects.search AS s (object_type_rid, generation, primary_key, search_text, fields)
        SELECT rid, version, d.* FROM objects.search_document(to_jsonb(NEW), columns) d
        ON CONFLICT (object_type_rid, generation, primary_key) DO UPDATE
            SET search_text = excluded.search_text, fields = excluded.fields
          WHERE s.fields IS DISTINCT FROM excluded.fields;
    END IF;

    RETURN NULL;
END
$$;

-- Install only after COPY, so the bulk load uses one INSERT SELECT and edits use the same projection.
CREATE FUNCTION objects.populate_search(source regclass, rid text, version bigint) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    columns text[];
BEGIN
    EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE', source);

    SELECT array_agg(a.attname ORDER BY (a.attnum = pk.indkey[0]) DESC, a.attname COLLATE "C")
      INTO columns
      FROM pg_attribute a
      JOIN pg_index pk ON pk.indrelid = a.attrelid AND pk.indisprimary
     WHERE a.attrelid = source AND a.attnum > 0 AND NOT a.attisdropped
       AND (a.attnum = pk.indkey[0] OR a.atttypid = 'text'::regtype);

    DELETE FROM objects.search WHERE object_type_rid = rid AND generation = version;

    EXECUTE format('
        INSERT INTO objects.search (object_type_rid, generation, primary_key, search_text, fields)
        SELECT $1, $2, d.* FROM %s t
        CROSS JOIN LATERAL objects.search_document(to_jsonb(t), $3) d', source)
        USING rid, version, columns;

    EXECUTE format('
        CREATE OR REPLACE TRIGGER sync_search AFTER INSERT OR UPDATE OR DELETE ON %s
        FOR EACH ROW EXECUTE FUNCTION objects.sync_search(%L, %L, %L)', source, rid, version, columns);
END
$$;

REVOKE EXECUTE ON FUNCTION objects.populate_search(regclass, text, bigint) FROM PUBLIC;

-- An open generation still belongs to its loader. Its commit will populate it after the load.
DO $$
DECLARE
    source record;
BEGIN
    FOR source IN
        SELECT c.oid, c.relname, substring(c.relname FROM 4 FOR 32)::uuid AS locator,
               split_part(c.relname, '_g', 2)::bigint AS generation
          FROM pg_class c
         WHERE c.relnamespace = 'objects'::regnamespace AND c.relkind = 'r'
           AND c.relname ~ '^ot_[0-9a-f]{32}_g[0-9]+$'
           AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'load_' || c.relname)
    LOOP
        PERFORM objects.populate_search(source.oid, 'ri.ontology.main.object-type.' || source.locator, source.generation);
        EXECUTE format('DROP INDEX IF EXISTS objects.%I', source.relname || '_search');
    END LOOP;
END
$$;

CREATE INDEX search_paradedb ON objects.search
    USING paradedb (id, (search_text::pdb.simple), fields);

ANALYZE objects.search;
RESET ROLE;
