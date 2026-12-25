-- Everything in the trash: what's trashed itself, and all that's under it. A listing leaves these out, instead of
-- calling library.is_live for every row. SECURITY DEFINER, as there: a trashed folder the user can't see still hides
-- what's in it. Always all of it, never a page: a trashed resource it left out would be listed as live.
-- Keep it in an uncorrelated subquery, `rid NOT IN (SELECT library.trashed_resources())`: that's what runs it once.
CREATE FUNCTION library.trashed_resources() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT a.resource_rid::text
      FROM library.resource trashed
      JOIN library.resource_ancestor a ON a.ancestor_rid = trashed.rid
     WHERE trashed.trashed_at IS NOT NULL
$$;
