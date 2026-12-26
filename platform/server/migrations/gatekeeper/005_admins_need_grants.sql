-- A workspace admin sees and changes only what they're granted, as everyone does. What stays theirs: making projects,
-- and managing the grants on anything, so nothing is ever locked away for good. Audit records every grant.

CREATE OR REPLACE FUNCTION gatekeeper.effective_ranks(p_resources foundations.rid[], p_user identity.user_rid)
RETURNS TABLE (resource_rid foundations.rid, rank integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT r.rid::foundations.rid,
           CASE
               WHEN NOT EXISTS (SELECT 1 FROM identity.user WHERE rid = p_user AND deactivated_at IS NULL) THEN 0
               ELSE coalesce((
                   SELECT max(ro.rank)
                     FROM library.resource_ancestor a
                     JOIN gatekeeper.role_grant g ON g.resource_rid = a.ancestor_rid
                     JOIN gatekeeper.role ro      ON ro.name = g.role
                    WHERE a.resource_rid = r.rid
                      AND (g.user_rid = p_user
                           OR g.group_rid IN (SELECT group_rid FROM identity.group_member WHERE user_rid = p_user))
               ), 0)
           END
      FROM unnest(p_resources) AS r(rid)
$$;

-- ── a project's creator owns it ─────────────────────────────────────────

CREATE FUNCTION gatekeeper.grant_project_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    INSERT INTO gatekeeper.role_grant (resource_rid, user_rid, role, granted_by)
    VALUES (NEW.rid, NEW.created_by, 'owner', NEW.created_by);
    RETURN NULL;
END $$;

CREATE TRIGGER project_owner
    AFTER INSERT ON library.resource
    FOR EACH ROW WHEN (NEW.type = 'project' AND NEW.created_by IS NOT NULL)
    EXECUTE FUNCTION gatekeeper.grant_project_owner();

-- The projects made before this, whose creators had access only as admins.
INSERT INTO gatekeeper.role_grant (resource_rid, user_rid, role, granted_by)
SELECT rid, created_by, 'owner', created_by
  FROM library.resource
 WHERE type = 'project' AND created_by IS NOT NULL
ON CONFLICT (resource_rid, user_rid) WHERE user_rid IS NOT NULL DO UPDATE SET role = 'owner';

-- ── policies ────────────────────────────────────────────────────────────

ALTER POLICY discover ON library.resource
    USING (rid           IN (SELECT gatekeeper.my_resources('discover'))
           OR parent_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON library.resource_ancestor
    USING (resource_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY discover ON library.lineage_edge
    USING (upstream_rid       IN (SELECT gatekeeper.my_resources('discover'))
           AND downstream_rid IN (SELECT gatekeeper.my_resources('discover')));

ALTER POLICY declarer ON library.lineage_edge
    USING (declared_by_rid IN (SELECT gatekeeper.my_resources('write')));

-- Reading grants keeps its rule (004_read_policies.sql): an admin reads them all.
ALTER POLICY grant_ ON gatekeeper.role_grant
    WITH CHECK ((SELECT gatekeeper.i_am_admin()) OR gatekeeper.can(resource_rid, 'manage'));

ALTER POLICY regrant ON gatekeeper.role_grant
    USING      ((SELECT gatekeeper.i_am_admin()) OR gatekeeper.can(resource_rid, 'manage'))
    WITH CHECK ((SELECT gatekeeper.i_am_admin()) OR gatekeeper.can(resource_rid, 'manage'));

ALTER POLICY revoke ON gatekeeper.role_grant
    USING ((SELECT gatekeeper.i_am_admin()) OR gatekeeper.can(resource_rid, 'manage'));
