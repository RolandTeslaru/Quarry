# Proposal · Access tokens

> For authentication in this checkout see [Gatekeeper](gatekeeper.md#2-authentication-and-membership).
> The token management flows below are design proposals.

## Current MCP access

MCP clients send the signed-in member’s session access token on every request to
[`/api/mcp`](../../ARCHITECTURE.md#library-and-datasets-over-mcp). Identity verifies the JWT and resolves the active member.
Each tool passes that principal to the same services as the web app. Gatekeeper and PostgreSQL row-level
security apply the member’s existing permissions. Opening a resource gives the client a handle for later
calls. It grants no additional access.

Forge keeps its existing job tokens. [`Recipe.getJobScope`](../../libraries/shared/domain/Forge/Recipe.ts)
limits each job to its producer, declared inputs and outputs.

## Deferred proposal — personal access tokens

Revisit personal access tokens (PATs) when clients need credentials that can be revoked independently of a
session, or when a user wants to give an agent less access than they have themselves.

### Token management

- Identity would expose `identity.accessTokens.create`, `list` and `revoke` under `/api/me/access-tokens`.
  Only the owner’s personal session could manage them. The Directory profile would host the controls.
- Show a random `quarry_pat_` secret once. Store its SHA-256 digest, display prefix, owner, name, scope and
  timestamps for creation, expiry, last use and revocation. Keep secrets out of the SDK store, query cache and logs.
- Use owner-only row policies and audit creation and revocation by token RID. Verify the token and current
  membership on each request. Revocation and expiry must prevent further use.

### Scope selection

A token could cap each service independently. The picker would offer `none`, `discover`, `read`, `write` and
`manage`, with exact resource overrides selected from Library. An omitted service allows nothing. A project
override covers that RID alone. The member’s current grants always set the upper bound.

For example, an agent could browse Library and write one dataset through Catalog.

```json
{
    "library": {
        "default": "read",
        "resources": {}
    },
    "catalog": {
        "default": "none",
        "resources": {
            "ri.catalog.main.dataset.0192f3a1-7c2e-7b4d-9a10-3f5e8c2d1b6a": "write"
        }
    }
}
```

Gatekeeper and row policies would need to evaluate the same service and RID. Each service in a composed
operation must check the caller’s permissions. For example, resolving a dataset by path still requires
Library access. A job started through a PAT must retain the caller’s restrictions when Forge issues a job token.

The prototype in `893c03d0` covered management and the scope contract. PAT authentication and service-aware
enforcement were unfinished. Databases that ran the prototype may retain its table and audit trigger.
Both `003_access_token` migration names are reserved for compatibility. Use new migration names if work resumes.

---

<details>
<summary>Earlier design for machine tokens and personal tokens (historical)</summary>

_Design, 2026-11-30. Not built. Its first users were to be OS Environment's nodes and the ForgeAgents; both were deleted
on 2026-12-02, when containers moved to Kubes ([kubes.md](kubes.md)), so the first user is now personal access tokens
for a CLI or SDK. The machine-token parts (§2's node example) stay as the design for a machine that calls Quarry
again._

An **access token** is how something that isn't a person's browser session proves who it is to Quarry: a node, a
ForgeAgent, later a user's script or CLI. Identity issues and checks them, as it already checks users' sessions.

---

## 1. Why

Every non-user caller today holds one **shared** secret from `.env`:

| Token | Held by | Opens |
| --- | --- | --- |
| `QUARRY_INTERNAL_TOKEN` | the server only | nothing since 2026-12-04 (the last `/api/internal/…` routes went); still the key IDE session secrets are signed with |
| ~~`FORGE_AGENT_TOKEN`~~ | ~~every ForgeAgent~~ | deleted 2026-12-02: the server runs jobs itself |
| ~~`OS_ENVIRONMENT_NODE_TOKEN`~~ | ~~every OS Environment node~~ | deleted 2026-12-02, with OS Environment |

A shared token says "a node is calling", never *which* one. So:

- **Any holder can be any node.** A node registers by name, so something holding the token could register as
  `overlord` with its own URL, and the service would send overlord's probe `exec`s, with revealed credentials, there.
- **No machine can be shut out alone.** Revoking means changing the secret everywhere.
- **Nothing says who called.** No audit, no `last_used_at`.

Users will need the same soon: a CLI, an SDK, or a script calling Quarry's API needs a personal access token.

### Not Keychain

Keychain holds **outbound** secrets: what Quarry sends to *other* systems (a Postgres password). They're encrypted,
because they must be revealed to be used. Access tokens are **inbound**: what others send to *Quarry*. They're only
ever checked, so they're stored **hashed** and can't be revealed, by anyone. "Who is calling?" is Identity's question:
`AuthGuard` and `IdentityService.verifyUserToken` already answer it for users. Foundry splits it the same way
(Multipass for authentication, credentials with Data Connection).

---

## 2. Example: enrolling overlord as a node

1. An admin adds a node named `overlord` (OS Environment's admin page, or a script). OS Environment creates its row,
   and asks Identity for a token for it.
2. Identity makes a random token, `quarry_node_7Kq9…`, stores its sha256, and returns the token **once**. The admin
   copies it into overlord's `.env` as `OS_ENVIRONMENT_NODE_TOKEN`.
3. The node starts and registers with that token. `AuthGuard` hashes it, finds the row, and turns it into a principal:
   *the node `ri.os-environment.main.node.01a3…`*. Registration takes the node from the principal, not from the
   request, and only updates its `url` and `last_seen_at`: a node can't claim to be another.
4. Later the token leaks, or overlord is retired: the admin revokes it. The next heartbeat gets a 401.

`identity.access_token` after step 2:

| rid | subject_kind | subject_rid | name | prefix | hash | created_by | last_used_at | revoked_at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ri.identity.main.access-token.01a3…` | `os-environment-node` | `ri.os-environment.main.node.01a3…` | overlord | `quarry_node_7Kq9` | `\x9f2c…` | the admin | | |

---

## 3. The model

```sql
CREATE TABLE identity.access_token (
    rid           identity.access_token_rid PRIMARY KEY,
    subject_kind  text NOT NULL CHECK (subject_kind IN ('os-environment-node', 'forge-agent', 'user')),
    subject_rid   foundations.rid NOT NULL,       -- the node, the agent, the user
    name          text NOT NULL,                  -- what it's for, as its issuer wrote it
    prefix        text NOT NULL,                  -- the token's first characters, shown to tell tokens apart
    hash          bytea NOT NULL UNIQUE,          -- sha256 of the token: the token itself is never stored
    created_by    identity.user_rid,              -- null when the system issued it
    created_at    timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz,                    -- null: until revoked
    last_used_at  timestamptz,                    -- at most once a minute, so a node's beats don't write each time
    revoked_at    timestamptz,
    revoked_by    identity.user_rid
);
```

- **The token:** `quarry_<kind>_` and 32 random bytes in base62. The prefix tells people and secret scanners (GitHub's
  scans for known prefixes) what it is. A plain sha256 is enough: the token is random, so it can't be guessed, and slow
  hashes (bcrypt) only matter for passwords people choose.
- **Shown once.** Lost means issued again: a subject may have several live tokens, so a new one goes in before the old
  one is revoked, with nothing down in between.
- **Bound to a subject.** The token *is* the identity: whoever holds it acts as that node, that agent, that user.

### Principals

`AuthGuard` resolves a token to a principal:

- a user's token: a `Principal.User`, as their session would, perhaps with a scope (to come with personal tokens);
- a machine's token: a new **`Principal.Machine { type: 'machine', kind, rid }`**. Machines aren't members: they have
  no grants and never pass Gatekeeper. Routes say which kinds they accept, as `@OSEnvironmentNodeOnly()` does now
  (`@MachineOnly('os-environment-node')`), and a handler takes the RID from the principal.

### Checking a token

A token starting `quarry_` is an access token; anything else is a session's JWT. For an access token, `AuthGuard`
hashes it and looks the hash up: live (not revoked, not expired) gives its principal, anything else a 401. The lookup
is cached in memory for 30 s, so a heartbeat every 10 s doesn't query each time; a revoke takes effect within those
30 s.

### Issuing and revoking

Through Identity's service, by the services that own the subjects:

| Call | Who may |
| --- | --- |
| `issueToken(principal, { subjectKind, subjectRid, name, expiresAt })` → `{ token, accessToken }` | machine subjects: admins (through the owning service: OS Environment enrolls nodes); a user's own: that user |
| `listTokens(principal, subject)` | the same: never the hash, never the token |
| `revokeToken(principal, rid)` | the same |

Every issue and revoke is audited.

---

## 4. The order

1. ~~Nodes~~ and ~~ForgeAgents~~: gone (2026-12-02). Kubernetes runs the containers; nothing outside the server
   calls it with a machine token today.
2. **Personal access tokens** for users, when there's a CLI or SDK: `identity.access_token`, issued from their profile
   (the Directory app), with an expiry and perhaps a scope.

`QUARRY_INTERNAL_TOKEN` stays as it is: only the server holds it.

---

## 5. Open questions

- **Expiry:** machines' tokens until revoked; users' with an expiry they choose (30, 90 days)?
- **Scopes for users' tokens:** the user's full access, or capped to resources (`Gatekeeper.Scope`, as jobs' tokens
  are)?
- **Where they're managed:** each subject's own page (the node's in OS Environment, the user's profile), and one
  admin list of every live token?

</details>
