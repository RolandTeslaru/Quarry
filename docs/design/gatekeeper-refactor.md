# Proposal · Gatekeeper refactor

> [Effective access](gatekeeper.md#5-effective-access) describes the implemented administrator role
> and grant inheritance. The alternative below has not replaced that behavior.

_Noted 2026-11-29. Not built. The model as built: [gatekeeper.md](gatekeeper.md); how its checks run with RLS:
[gatekeeper-and-rls.md](gatekeeper-and-rls.md)._

Changes to how Gatekeeper decides access, collected while designing Data Connection's connector workspaces
([data-connection.md](data-connection.md)).

---

## 1. Admins are normal users who can grant

**Today** an admin is `identity.user.workspace_role = 'admin'`: the first person to sign in
(`IdentityService.bootstrapAdmin` → `UserRepository.insertFirstAdmin`). Being one counts in four places:

| Where | What it does |
| --- | --- |
| `gatekeeper.effective_ranks` (`gatekeeper/001_initial.sql`, `WHEN … workspace_role = 'admin' THEN 4`) | **a bypass**: owner on every resource, so every read, write and grant passes |
| `gatekeeper.i_am_admin()`, in `library.resource`'s insert policy | only admins create projects |
| `AuditService.list` | only admins read the audit log |
| `IdentityService` | a scoped token (a job, a check) is never an admin |

Because of the bypass, an admin never sees a permission problem: the dev workspace's only person is its admin, so
nothing permission-related has been seen working.

**After:** an admin is a member with the roles granted to them, plus the right to manage grants anywhere.

1. **No bypass.** `effective_ranks` gives an admin at least `discover` (1) on every resource, not owner (4): they
   see the names and the tree, to find what to share, but not the contents.
2. **Admins manage grants anywhere.** The `gatekeeper.role_grant` policies (read, grant, regrant, revoke) take
   `gatekeeper.can(resource_rid, 'manage') OR gatekeeper.i_am_admin()`, and `GatekeeperService` the same wherever it
   checks `manage` itself.
3. **Unchanged:** only admins create projects; only admins read the audit log; a scoped token is never an admin.

An admin can grant themselves owner on anything, so this stops access by accident and makes it deliberate and
visible (the grant is audited), as `sudo` does. It isn't a wall.

**Migration:** after the change, an admin sees only what they're granted. On a workspace that relied on the bypass,
grant the admin owner on the projects they work in first.

---

## 2. Related, undecided

- **A Share dialog.** The grant routes exist (`GET /api/resources/:rid/grants`, `PUT` there, `POST …/grants/revoke`,
  `manage` to change), but no screen calls them: grants today come from seeds, tests and services.
- **Resource flags**, decided 2026-11-29, built (no UI yet): on/off switches that change behaviour, never values (an icon or a colour is
  appearance, not a flag).
  - Stored as the list of flags that are on: `library.resource.flags text[] NOT NULL DEFAULT '{}'
    CHECK (flags <@ ARRAY['hidden'])`. The database refuses an unknown flag; adding one extends the CHECK. Not a
    Postgres enum array: node-postgres returns one as the raw string `{hidden}`, `text[]` as an array.
  - Read as an object: `LibraryDB.Resource.toBase` maps `'{hidden}'` to `flags: { hidden: true }`
    (`Library.Resource.Flags`, every flag a boolean, false when absent), so code reads `resource.flags.hidden`, never
    `.includes`.
  - `hidden`: left out of listings and search unless asked for, with a "Show hidden items" toggle in the explorer, as
    in Finder; opening one by RID or path still works. Data Connection's hidden folder per project, holding its
    sources' workspaces, needs it.
  - API: `GET /api/resources/:rid/children?includeHidden=true`; `PUT` and `DELETE /api/resources/:rid/flags/:flag`,
    write on the resource as for a rename (`LibraryService.setFlag`).
- **Others read-only** (macOS-style): anyone not granted on a resource directly gets at most `read` on it, whatever
  they inherit. Data Connection's hidden folder needs it, so project editors can't rename, move or delete it. Open:
  opt-in per resource (a flag) or the default for everything, which would make a project editor unable to edit what
  others created.
