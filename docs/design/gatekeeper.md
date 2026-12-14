# Gatekeeper

Gatekeeper answers whether a principal can perform an action on a Library resource. It combines
[role grants](../../platform/server/migrations/gatekeeper), group membership and the resource's ancestry.
See [row-level security](gatekeeper-and-rls.md) for enforcement and [Audit](audit.md) for access records.

## 1. Principles

Permissions attach to stable resource RIDs. Moving a resource changes its ancestors, so inherited
access can change even when direct grants stay the same. A scoped job token further limits what the
user can do through that job.

## 2. Authentication and membership

GoTrue supplies the login session. The [authentication guard](../../platform/kernel/auth/auth.guard.ts)
extracts a bearer token. [Identity](../../platform/kernel/services/Identity/identity.service.ts) verifies
it and resolves an active workspace member. A valid login alone is insufficient for workspace access.
The configured bootstrap email can establish the first administrator.

## 3. Principals

| Kind | Identity for a repository operation |
| --- | --- |
| User | Member RID, with a resource scope when present |
| Delegate | A named operation acting for a user, such as a schedule firing for its owner |
| Service | System work such as durable delivery and cleanup |

A service account stored as a workspace member can receive resource grants. It is distinct from a
service principal. For instance, Data Connection grants its account access to credentials, while
a system sweep runs under a service principal.

## 4. Roles and actions

| Role | Minimum action it adds |
| --- | --- |
| `discoverer` | `discover` |
| `viewer` | `read` |
| `editor` | `write` |
| `owner` | `manage` |

Each role includes the lower ranks. The [role](../../libraries/shared/domain/Gatekeeper/Role.ts) and
[action](../../libraries/shared/domain/Gatekeeper/Action.ts) contracts define the mappings.

## 5. Effective access

The [rank function](../../platform/server/migrations/gatekeeper/001_initial.sql) takes the highest matching
grant to the user or one of their groups on the resource or any ancestor. Missing or deactivated users
get rank zero. Active workspace administrators receive owner rank. A weaker grant on a child cannot
reduce an inherited grant. Revoking a direct grant may leave inherited access intact.

[GatekeeperService](../../platform/kernel/services/Gatekeeper/gatekeeper.service.ts) applies the token's
scope and checks liveness on assertions unless the caller explicitly permits trash. The
[Forge job scope](../../libraries/shared/domain/Forge/Recipe.ts) includes the producer, declared inputs
at their required actions and outputs at write. A grant alone cannot extend that scope.

## 6. API

[GrantsController](../../platform/server/src/services/Gatekeeper/controllers/http.controller.ts) lists and
sets direct grants with GET and PUT on `/api/resources/:rid/grants`. POST to the same path with
`/revoke` removes a subject's grant. Read is required to list grants and manage to change them.
A direct grant listing is not a calculation of the user's effective rank.

## 7. Cost and caching

A request-local [memo](../../platform/kernel/services/Gatekeeper/request-memo.ts) saves repeated rank
lookups. Use `assertAll` for a set that must all pass and `filter` to select permitted resources.
Row-level security continues to apply to the queries themselves.
