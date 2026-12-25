-- Run with psql on an isolated PostgreSQL 17 database with pg_search 0.28 installed.
-- Both layouts receive the same rows. The transaction rolls back every benchmark table.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL client_min_messages = error;
SET LOCAL jit = off;
SET LOCAL max_parallel_workers_per_gather = 0;
CREATE SCHEMA ontology_query_measure;
SET LOCAL search_path = ontology_query_measure, public;

CREATE TABLE timings (
    types integer, layout text, workload text, run integer,
    planning_ms numeric, execution_ms numeric
);

CREATE TABLE builds (types integer, layout text, elapsed_ms numeric, bytes bigint);

DO $$
DECLARE
    type_count  integer;
    i           integer;
    repetition  integer;
    layout_name text;
    scenario    text;
    predicate   text;
    source      text;
    statement   text;
    plan        json;
    started     timestamptz;
    size_bytes  bigint;
    result      jsonb;
    expected    jsonb;
BEGIN
    FOREACH type_count IN ARRAY ARRAY[1, 8, 32] LOOP
        CREATE TABLE combined AS
            SELECT n AS id,
                   1 + (n - 1) / 8192 AS kind,
                   CASE WHEN n % 173 = 0 THEN 'Elena Ionescu'
                        WHEN n % 5 = 0 THEN 'Elena Marin'
                        ELSE 'Sofia Stanescu' END AS title,
                   (ARRAY['Bucharest', 'Paris', 'Berlin', 'Athens'])[1 + n % 4] AS city,
                   md5(n::text) AS detail
              FROM generate_series(1, type_count * 8192) n;

        FOR i IN 1..type_count LOOP
            EXECUTE format('CREATE TABLE part_%s AS SELECT * FROM combined WHERE kind = %s', i, i);
            EXECUTE format('ANALYZE part_%s', i);
        END LOOP;
        ANALYZE combined;

        started := clock_timestamp();
        CREATE INDEX combined_search ON combined USING paradedb (id, kind, title, city, detail);
        INSERT INTO builds VALUES (
            type_count, 'shared', 1000 * extract(epoch FROM clock_timestamp() - started), pg_relation_size('combined_search')
        );

        started := clock_timestamp();
        size_bytes := 0;
        FOR i IN 1..type_count LOOP
            EXECUTE format('CREATE INDEX part_%s_search ON part_%s USING paradedb (id, kind, title, city, detail)', i, i);
            size_bytes := size_bytes + pg_relation_size(format('part_%s_search', i));
        END LOOP;
        INSERT INTO builds VALUES (
            type_count, 'separate', 1000 * extract(epoch FROM clock_timestamp() - started), size_bytes
        );

        FOREACH scenario IN ARRAY ARRAY['typo', 'prefix', 'scoped', 'counts'] LOOP
            predicate := CASE scenario
                WHEN 'typo' THEN $q$title &&& 'elena ionesu'::pdb.fuzzy(1)$q$
                WHEN 'prefix' THEN $q$title @@@ pdb.phrase_prefix(ARRAY['ele'])$q$
                WHEN 'scoped' THEN $q$title &&& 'elena' AND city = 'Paris' AND kind = 1$q$
                WHEN 'counts' THEN $q$title &&& 'elena'$q$
            END;

            FOR repetition IN 0..15 LOOP
                FOREACH layout_name IN ARRAY ARRAY['shared', 'separate'] LOOP
                    IF layout_name = 'shared' THEN
                        source := 'SELECT * FROM combined WHERE ' || predicate;
                    ELSE
                        SELECT string_agg(format('SELECT * FROM part_%s WHERE %s', k, predicate), ' UNION ALL ')
                          INTO source
                          FROM generate_series(1, CASE WHEN scenario = 'scoped' THEN 1 ELSE type_count END) k;
                    END IF;

                    IF scenario = 'counts' THEN
                        statement := 'SELECT kind, count(*) FROM (' || source || ') hits GROUP BY kind ORDER BY kind';
                    ELSE
                        statement := 'SELECT * FROM (' || source || ') hits ORDER BY title COLLATE "C", kind, id LIMIT 25';
                    END IF;

                    IF repetition = 0 THEN
                        EXECUTE 'SELECT jsonb_agg(t) FROM (' || statement || ') t' INTO result;
                        IF result IS NULL THEN
                            RAISE EXCEPTION 'No matches for %', scenario;
                        END IF;
                        IF layout_name = 'shared' THEN
                            expected := result;
                        ELSIF result IS DISTINCT FROM expected THEN
                            RAISE EXCEPTION 'Layout mismatch for % types, %', type_count, scenario;
                        END IF;
                    ELSE
                        EXECUTE 'EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) ' || statement INTO plan;
                        INSERT INTO timings VALUES (
                            type_count, layout_name, scenario, repetition,
                            (plan->0->>'Planning Time')::numeric,
                            (plan->0->>'Execution Time')::numeric
                        );
                    END IF;
                END LOOP;
            END LOOP;
        END LOOP;

        DROP TABLE combined;
        FOR i IN 1..type_count LOOP
            EXECUTE format('DROP TABLE part_%s', i);
        END LOOP;
    END LOOP;
END $$;

SELECT types, layout, round(elapsed_ms, 1) AS build_ms, pg_size_pretty(bytes) AS index_size
FROM builds ORDER BY types, layout;

SELECT types, workload, layout,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY planning_ms)::numeric, 2) AS plan_ms,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY execution_ms)::numeric, 2) AS exec_ms,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY planning_ms + execution_ms)::numeric, 2) AS median_ms,
       round(percentile_cont(0.95) WITHIN GROUP (ORDER BY planning_ms + execution_ms)::numeric, 2) AS p95_ms
FROM timings GROUP BY types, workload, layout ORDER BY types, workload, layout;
ROLLBACK;
