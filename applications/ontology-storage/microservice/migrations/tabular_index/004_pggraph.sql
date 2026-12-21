CREATE EXTENSION IF NOT EXISTS graph VERSION '1.2.1';

GRANT USAGE, CREATE ON SCHEMA graph TO holocron_service;
GRANT USAGE ON SCHEMA graph TO wayfinder_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA graph TO holocron_service, wayfinder_reader;
GRANT INSERT, UPDATE, DELETE ON graph._graphs TO holocron_service;
GRANT DELETE ON graph._registered_edges, graph._registered_tables, graph._registered_filter_columns,
    graph._build_jobs, graph._maintenance_jobs, graph._projection_generations TO holocron_service;

SET LOCAL ROLE holocron_service;

-- pgGraph must commit registration before it can build a projection.
CREATE TABLE objects.graph_projection (
    name     text PRIMARY KEY,
    sources  text[] NOT NULL,
    ready    boolean NOT NULL DEFAULT false
);

REVOKE SELECT ON objects.graph_projection FROM wayfinder_reader;

CREATE FUNCTION objects.retire_graphs(source text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    projection text;
    edge text;
    node oid;
BEGIN
    FOR projection IN
        DELETE FROM objects.graph_projection WHERE source = ANY(sources) RETURNING name
    LOOP
        FOR edge IN
            SELECT e.label FROM graph._registered_edges e
            JOIN graph._graphs g USING (graph_id) WHERE g.graph_name = projection
        LOOP
            PERFORM graph.remove_edge_from_graph(projection, edge);
        END LOOP;

        FOR node IN
            SELECT t.table_oid FROM graph._registered_tables t
            JOIN graph._graphs g USING (graph_id) WHERE g.graph_name = projection
        LOOP
            PERFORM graph.remove_table_from_graph(projection, node);
        END LOOP;

        PERFORM graph.drop_graph(projection);
    END LOOP;
END
$$;

RESET ROLE;
