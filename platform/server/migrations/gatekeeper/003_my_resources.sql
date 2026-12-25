-- library.resource's rule asks for everything the user can discover once per statement, instead of calling
-- gatekeeper.can for every row: starting a query per row took nearly all of a listing's time.

-- Everything the current user may do this to, as gatekeeper.can answers it for one resource. An admin without a scope
-- can do anything: a policy asks gatekeeper.i_am_admin first, and this leaves them out.
-- Keep it in an uncorrelated subquery, `rid IN (SELECT gatekeeper.my_resources('discover'))`: that's what runs it once.
CREATE FUNCTION gatekeeper.my_resources(p_action gatekeeper.action) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    WITH me AS (
        SELECT rid
          FROM identity.user
         WHERE rid = nullif(current_setting('app.user_rid', true), '')
           AND deactivated_at IS NULL
    ),
    my_groups AS (
        SELECT m.group_rid
          FROM identity.group_member m
          JOIN me ON me.rid = m.user_rid
    ),
    my_grants AS (
        SELECT g.resource_rid
          FROM gatekeeper.role_grant g
          JOIN gatekeeper.role ro ON ro.name = g.role
         WHERE (g.user_rid IN (SELECT rid FROM me) OR g.group_rid IN (SELECT group_rid FROM my_groups))
           AND ro.rank >= CASE p_action
                   WHEN 'discover' THEN 1
                   WHEN 'read'     THEN 2
                   WHEN 'write'    THEN 3
                   WHEN 'manage'   THEN 4
               END
    ),
    my_scope AS (
        SELECT nullif(current_setting('app.scope', true), '')::jsonb AS entries
    )

    -- Without a scope: everything granted, and all that's under it.
    SELECT a.resource_rid::text
      FROM my_grants g
      JOIN library.resource_ancestor a ON a.ancestor_rid = g.resource_rid
     WHERE (SELECT entries FROM my_scope) IS NULL

    UNION ALL

    -- With one: at most the few resources it names.
    SELECT named.rid
      FROM my_scope, jsonb_object_keys(entries) AS named(rid)
     WHERE gatekeeper.can(named.rid, p_action)
$$;

ALTER POLICY discover ON library.resource
    USING ((SELECT gatekeeper.i_am_admin())
           OR rid        IN (SELECT gatekeeper.my_resources('discover'))
           OR parent_rid IN (SELECT gatekeeper.my_resources('discover')));
