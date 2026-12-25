SET LOCAL ROLE holocron_service;

-- The login names the one generation it may index: load_ot_<uuid>_g<n>.
CREATE FUNCTION objects.populate_generation_search() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    parts text[] := regexp_match(session_user, '^load_(ot_([0-9a-f]{32})_g([0-9]+))$');
BEGIN
    PERFORM objects.populate_search(
        format('objects.%I', parts[1])::regclass,
        'ri.ontology.main.object-type.' || parts[2]::uuid,
        parts[3]::bigint
    );
END
$$;

REVOKE EXECUTE ON FUNCTION objects.populate_generation_search() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION objects.populate_generation_search() TO holocron_job;

RESET ROLE;
