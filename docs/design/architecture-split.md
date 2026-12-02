# Splitting Quarry into services

**Undone on 2026-11-15:** Quarry runs as one server again. The applications keep their packages and boundaries; the processes, NATS, service tokens and per-service logins are gone — see [§12](#12-back-to-one-process-2026-11-15). Everything above §12 is the record of the split.

_Plan, 2026-10-31. Not started. From [architecture-today.md](architecture-today.md) (the system as built) and the decisions taken in discussion that day. What's decided is in §1; what each piece becomes in §2–§6; the cross-service writes and how each stays consistent in §7; how services call each other in §8; the order in §10; what's still open in §11._

## 1. Decisions

| Decision | Choice |
|---|---|
| Shape | **A main server that owns the platform**, plus **product services** — Catalog, Forge, Audit, Keychain, Code Workspace, Data Connection — each its own NestJS process |
| Database | **One Postgres**, the schemas as today. **A database role per service**, not a database per service |
| Migrations | **The main server migrates every schema**, the services' included. A service never runs DDL |
| Releases | **Lockstep**: a Quarry release updates every service at once, all built from one commit. No mixed versions, so no compatibility window between services, schemas and the shared package |
| Shared code | A **shared kernel** package every server imports: IAM (read), Gatekeeper (read), Library (typed writes), Realtime (emit), the audit and durable-queue writers |
| Platform writes | Only the main server writes **users, groups, memberships, grants**, and **moves, renames and trashes folders and projects** |
| Library | Each service **creates, renames, moves, trashes and restores resources of its own type**, and may **create folders** — enforced by Postgres, per role |
| Audit | Its own service, fed by **events through the outbox** — asynchronous, but never lost |
| Data Connection | Keeps writing datasets through Catalog's API for now; **later a sync becomes a Forge job** (a recipe with an ingestion runtime), as in Foundry |
| Tokens | **The main server mints every token** Quarry signs: session tokens (IDE, checks, jobs), tokens for a user for a purpose, service tokens (§8) |
| Service-to-service | **NestJS microservices over NATS**, through an **injectable client per service** (`this.forge.publishRecipes(…)`), generated from that service's contracts; never the public HTTP. **Authenticated per service**: every call says which service is calling, besides which user it acts for (§8) |
| Browsers | **Through the main server, as a reverse proxy** to each service. Services call each other directly, not through it |
| Layout (decided 2026-11-01) | **`platform/`** — `server` (the main server, `@quarry/platform-server`), `kernel` (`@quarry/platform-kernel`), `system-worker`, `frontend`. **`applications/<application>/<part>`** — `server`, `worker`, `runtime`, `agent`, `vscode-extension`, named `@quarry/<application>-<part>` (the VS Code extension keeps its extension name, `quarry-code-workspace`). **`libraries/`** — `shared`, `standard-ui`, `integrations`. Each application's backend is its **server**; Code Workspaces' and Forge's stays in the main server until their phases |

## 2. The target

```mermaid
flowchart LR
    subgraph Browser
        web["Frontend"]
        ide["IDE iframe"]
    end

    subgraph Main["Main server: the platform"]
        iam["IAM writes: users, groups"]
        gkw["Grants: grant, revoke"]
        lib["Library app: projects, folders,<br/>any resource's rename, move, trash"]
        gw["Realtime gateway /socket"]
        mig["Migrations, every schema"]
    end

    subgraph Services["Product services"]
        cat["Catalog<br/>datasets, storage, DuckDB"]
        forge["Forge<br/>recipes, builds, jobs"]
        audit["Audit<br/>access events, Recents"]
        key["Keychain<br/>credentials, the encryption key"]
        cws["Code Workspace<br/>workspaces, git, CI, sessions"]
        dc["Data Connection<br/>sources, syncs"]
    end

    subgraph Exec["Executors, as today"]
        cww["Code Workspace worker"]
        agent["ForgeAgent"]
        dcw["Data Connection worker"]
        sys["System worker"]
    end

    pg[("Postgres<br/>one role per service")]
    redis[("Redis")]

    web --> Main
    web --> Services
    ide --> cww
    Main --> pg
    Services --> pg
    Services -- "outbox: audit events, cross-service work" --> redis
    redis --> audit
    forge -- "API" --> cat
    cws -- "API: publish" --> forge
    cws -- "API: ensure datasets" --> cat
    dc -- "API" --> cat
    dc -- "API: credential for a run" --> key
    cww --> cws
    agent --> forge
    dcw --> dc
    sys --> Services
```

Every server, main or product, also has the **shared kernel** in-process (§4), so permission checks, identity lookups and Library writes never cross the network.

## 3. What each server owns

| Server | Schema(s) it writes | Resource type(s) | Also |
|---|---|---|---|
| **Main** | `identity` (users, groups, memberships), `gatekeeper.role_grant`; `library` for any type | `project`, `folder`; any type for rename, move, trash, restore from the Library app | migrations; the Realtime gateway (`/socket`); GoTrue's admin side (bootstrap admin) |
| **Catalog** | `catalog` | `dataset` | object storage, DuckDB, read and upload passes, storage GC |
| **Forge** | `forge` | — (recipes, builds and jobs aren't Library resources) | the `run-job` queue; the ForgeAgent's endpoints |
| **Audit** | `audit` | — | consumes audit events; serves Recents |
| **Keychain** | `keychain` | `credential` | **the only holder of `QUARRY_ENCRYPTION_KEY`** |
| **Code Workspace** | `code_workspace` | `workspace` | git repositories, CI (`run-check`), sessions; its worker and IDE proxy |
| **Data Connection** | `data_connection` | `source` | syncs, probes; its worker |

## 4. The shared kernel

One package (working name `@quarry/platform-kernel`), imported by every server, same version everywhere (lockstep).

| Part | Gives | Reads / writes |
|---|---|---|
| **Auth** | `AuthGuard`, `TokenVerifier` (GoTrue JWT, locally), principals, the internal-token guard | reads `identity.user` (`resolveMember`) |
| **IAM (read)** | `me`, `getUser` — what Code Workspace uses today | reads `identity.user` |
| **Gatekeeper (read)** | `rank`, `can`, `assert`, `filter`, `@SecurityGate`, `@RequireLive`, the per-request memo | calls `gatekeeper.effective_ranks` (`SECURITY DEFINER`: no table access needed); a refusal → an audit event |
| **Library** | `@EnsureResource(type)`, `get`, `path`, `getByPath`, `findByPath`, `getDestination`, `trash` / `restore` / `rename` / `move` of the caller's type | reads `library.*`; writes `library.resource` within the role's policies (§5) — **in the caller's transaction**, so a resource's Library row and its own row stay atomic |
| **Realtime (emit)** | `emitEvent` | Redis publish |
| **Audit (emit)** | `record`, `recordOpen`, `recordDenied`, `@Audit` | an outbox message in the caller's transaction (§7) |
| **Durable queues, database** | `defineDatabase` with the service's roles, `@Transactional`, the outbox writer and relay | `foundations.outbox` |

What stays in the main server only: IAM writes, `grant` / `revoke`, the Library app's generic endpoints, the gateway.

## 5. Database roles

Today: one owner connection; user transactions `SET LOCAL ROLE quarry_user`. Target: **two roles per service**, mirroring today's pair.

| Role | Kind | Used for | Gets |
|---|---|---|---|
| `<service>_service` (e.g. `code_workspace_service`) | `LOGIN` — the service's connection | its system work (`Principal.SELF`): workers' internal endpoints, sweeps | its own schema's tables, through permissive policies `TO <service>_service USING (true)` on **its tables only** — no `BYPASSRLS`, so its system work can't touch other schemas' rows |
| `<service>_user` (e.g. `code_workspace_user`) | `NOLOGIN` — the service switches to it for a user's transaction | users and delegates, as today | the Gatekeeper policies (as `quarry_user` has today) on the tables it's granted; its type restriction on `library.resource` |

**Grants** follow §3 and §4: each `<service>_user` gets its own schema's tables as `quarry_user` has them today; select on `library.*` and `identity.user`; `EXECUTE` on Gatekeeper's functions; insert on `foundations.outbox`. Nothing on another product's schema — that goes through the other service's API.

**One function makes them** (built 2026-11-01): `foundations.create_service_roles(schema, resource_types)` in `migrations/foundations/001_initial.sql`, called once at the end of each service's schema's migration — `SELECT foundations.create_service_roles('catalog', ARRAY['dataset'])`. It creates both roles and grants everything below. Its schema's tables are granted whole (select, insert, update, delete) to both roles: row-level security decides what a user may do — a command with no policy is refused — so per-table grants would only repeat the policies. Kysely's migration history (`<schema>.kysely_migration`) is left out: only the main server migrates.

**Library's type rule** — one restrictive policy per role, on top of Gatekeeper's permissive ones (a row must pass both):

```sql
-- Code Workspace: its own type, and new folders.
CREATE POLICY code_workspace_types ON library.resource AS RESTRICTIVE
    FOR INSERT TO code_workspace_user WITH CHECK (type IN ('workspace', 'folder'));
CREATE POLICY code_workspace_changes ON library.resource AS RESTRICTIVE
    FOR UPDATE TO code_workspace_user USING (type = 'workspace') WITH CHECK (type = 'workspace');
```

So a service can create, rename, move, trash and restore only its own resources, and create folders; the user still needs write on the parent (and on the new parent for a move), as today. **Folders and projects are only changed by the main server**: trashing or moving a folder affects everything inside it, whatever the type — a Library operation, not a product's. `library.resource_ancestor` stays maintained by Library's `SECURITY DEFINER` triggers, so it follows every move whoever made it.

**To verify before relying on it:** that Postgres applies policies written `TO quarry_user` to a member role created with `GRANT quarry_user TO code_workspace_user WITH INHERIT FALSE` (Postgres 16+: membership without the privileges). If it does, today's policies stay as written and privileges are granted per role; if not, the policies are rewritten `TO` each service's user role.

## 6. The services, one by one

**Catalog** — the strongest case: storage, DuckDB and file I/O are a different workload from the API (DuckDB in the API's process is a known concern, [catalog-storage.md](catalog-storage.md)). Its API to others: `get`, `getByReference`, `getOrCreateByReference`, `createDataset`, transactions (`open`, `openBatch`, `registerChanges`, `commit`, `commitBatch`, `abort`, `abortBatch`), storage (`getReadPasses`, `getUploadPass`, `registerFile`).

**Forge** — the build control plane. Calls Catalog for everything about datasets; receives recipes from Code Workspace; serves the ForgeAgent. Mints the job's token (§10).

**Audit** — consumes the audit events, stores them in `audit.access_event`, serves Recents (the user's opens). Nothing calls it synchronously.

**Keychain** — the secrets service, and the only process holding `QUARRY_ENCRYPTION_KEY` (today the main server and the Data Connection worker both do). Hands **decrypted** credentials only to a caller entitled to that use — a sync run of a source using the credential — instead of handing out the key.

**Code Workspace** — workspaces, git hosting, CI and sessions, with its worker and IDE proxy as today; the worker's internal calls go to it instead of the main server. Calls Catalog and Forge when a check publishes.

**Data Connection** — sources, syncs and probes, with its worker. Calls Keychain for a run's credential and Catalog for the output dataset. **Later:** a sync becomes a Forge job — a recipe kind with an ingestion runtime ("adapters", [forge-runtimes.md](forge-runtimes.md)) — and Data Connection stops writing datasets itself.

## 7. Cross-service writes

Inside one service nothing changes: its rows, its Library rows, its outbox messages are one transaction. Between services, each write today becomes:

| Today (one process) | After | Consistency |
|---|---|---|
| **Forge commits a job's outputs in its own transaction** (`TransactionRepository.commitBatch`), then schedules the children in the same one | Forge marks the job succeeded and adds **"commit these outputs"** to the outbox, in one transaction; Catalog commits them (**idempotent**: committing a committed transaction is a no-op) and emits **"committed"**; Forge schedules the children on it | the guarantee stays — no child is claimed before its parent's outputs are committed. A lost or repeated message is re-sent or ignored, by the outbox |
| Forge opens a build's output transactions (`openBatch`), then inserts the build | **unchanged in shape**: already open-then-insert, with `abortBatch` on failure and storage GC aborting leftovers | already a remote-safe order |
| Forge aborts outputs on failure or cancel | Catalog's API (`abortBatch`), retried; storage GC as the backstop | as today's failure path |
| **Code Workspace publishes a passing check**: ensures datasets in Catalog, then publishes recipes in Forge | the same two calls, over the API, both **idempotent** (get-or-create; publishing the same commit's recipes again replaces them); the check run is `published` only once both succeed — otherwise it stays unpublished, and publishing is retried | a check is never half-published: Forge's recipes only point at datasets that exist |
| Data Connection writes a sync's dataset (open, register, commit) | Catalog's API, the run holding its transaction; abort on failure, storage GC as the backstop | as today |
| Data Connection gets a run's credential (`getEncryptedBlob`, decrypted in the worker) | Keychain's API returns the **decrypted** credential for that run, checked by Keychain | the key leaves the worker |
| Audit records (`recordOpen`, `recordDenied`, `@Audit`) in the caller's transaction | an **audit event in the caller's outbox**, in its transaction; Audit consumes and stores it | **not fire-and-forget**: a crash or a Redis restart can't lose a record (credential reveals, data reads are evidence) |
| Realtime emits | the shared kernel publishes to Redis, as today | best effort, as today |
| The gateway authorizes a build's channel through Forge's service | **as built (phase 3):** a microservice call, `forge.get-build`, as the user with the socket's own token — the in-process `ForgeService.getBuild` it was, so RLS on `forge.build` still decides. (The plan was a read of `forge.build` in the main server, under the user's RLS — more new code than the port needed) | one call per subscribe to a build's channel |

## 8. Calls between services

### Three kinds of call

| Kind | Example | Who may call | Authorized as | Carried by |
|---|---|---|---|---|
| **Public** | create a build, get a dataset, open a session | browsers (and the IDE's extension) | the user — Gatekeeper, nothing more | **HTTP**, through the main server's reverse proxy |
| **Service** | publish a check's recipes, commit a job's outputs, a run's decrypted credential, a build for a user | the services that call names allows, **never a browser** | the calling service, and the user it acts for where there is one | **NestJS microservices over NATS**, internal network only |
| **Executor** | claim a job, report a check step | the workers and the ForgeAgent | their own credential | HTTP internal endpoints, as today (may move to the transport later) |

**The rule: services never call each other's HTTP.** Everything one service asks of another — even "create this build as this user", which a browser could also ask — is a microservice call. Public endpoints are for browsers only, so the two can't be confused, and a microservice call has no HTTP route the proxy could ever expose.

### Hybrid apps on NATS

Each service is a NestJS **hybrid app**: `NestFactory.create(…)` serves HTTP (public endpoints, through the main server's proxy), and `app.connectMicroservice(…)` serves its **microservice calls** over **NATS**.

Why NATS: a request goes to **one** instance of a queue group, so a service scales out without handling a call twice — Nest's Redis transport is pub/sub, where every instance gets every request; TCP needs a load balancer and discovery in front; gRPC would mean `.proto` files beside the zod contracts. NATS is one small server to run.

**Not on the transport:** anything that must survive the callee being down. Nest's microservice events aren't durable on any transport. Forge's "commit these outputs" and audit events stay on the **outbox and durable queues** (§7).

### Contracts

In the shared domain, next to each domain's public API, in the `Stdio` style:

```ts
export namespace Forge.Microservice {
    export namespace PublishRecipes {
        export const PATTERN  = 'forge.publish-recipes'
        export const Request  = z.object({ workspaceRid: CodeWorkspace.Rid, branch: Foundations.Branch, recipes: PublishedRecipe.array() })
        export const Response = z.object({ recipes: Recipe.Schema.array() })
    }

    export namespace CreateBuild { /* PATTERN, Request, Response */ }

    /** Everything Forge serves to other services, by method name. */
    export const Calls = {
        publishRecipes: PublishRecipes,
        createBuild:    CreateBuild,
    }
}
```

`Forge.Microservice.Calls` is **the whole service-only surface of Forge**, in one place.

### The client: an injectable module per service

```ts
@Injectable()
export class CIService {
    constructor(private readonly forge: ForgeClient) {}

    async publish(principal: Principal.User, run: CheckRun.Schema, recipes: PublishedRecipe[]): Promise<void> {
        await this.forge.publishRecipes(principal, { workspaceRid: run.workspaceRid, branch: run.branch, recipes })
    }
}
```

- **Generated from `Calls`**, not written by hand: a mapped type plus one helper (`createMicroserviceClient(Forge.Microservice.Calls)`) turn each entry into a method `(principal, request) => Promise<Response>`, typed from the contract. Adding a call to `Calls` adds the method — no per-method wrapper to keep in step.
- **Each method** sends `{ principal, request }` with the call's `PATTERN`, attaches the identities (below), and parses the response with the contract.
- **`ForgeClientModule`** provides `ForgeClient`, configured with the transport and the calling service's credentials; a service imports the clients of the services it calls. Clients and their modules live in a shared server package; contracts in `@quarry/shared/domain/<Domain>`.

### The handlers

On the callee, a controller of its own, apart from the public HTTP ones:

```ts
@Controller()
export class ForgeMicroserviceController {

    constructor(private readonly forge: ForgeService) {}

    @MicroserviceCall(Forge.Microservice.PublishRecipes, { from: ['code-workspace'] })
    publishRecipes(@Caller() principal: Principal.User, @Payload() request: Forge.Microservice.PublishRecipes.Request) {
        return this.forge.recipes.publish(principal, request.workspaceRid, request.branch, request.recipes)
    }
}
```

`@MicroserviceCall(call, { from })` is `@MessagePattern(call.PATTERN)` plus a **guard** (a valid service token, from one of `from`), zod parsing of the request, and resolving `@Caller()` — the principal the call acts as. Inside, it's the same service code as today: Gatekeeper and RLS apply to that principal.

### Identities on a call

| In the message | Says | Checked |
|---|---|---|
| **Service token** | the calling service | the guard: signature, audience (this service), and `from` |
| **User token** — or none for a service principal | the acting user | the shared kernel's `TokenVerifier`, then Gatekeeper and RLS as that user — exactly as if they had called |

The client fills both in. The **service token** it holds and refreshes. The **user token** is the current request's — the shared kernel keeps it in AsyncLocalStorage for the request, as `RequestMemo` keeps ranks — or, for deferred work (a build waiting on a check), one the main server mints for that user and purpose. A delegate travels as its user's token plus `via`.

**Service tokens** — short-lived JWTs from the main server (`sub` the calling service, `aud` the callee), requested with each service's own secret and refreshed. Signed with an **asymmetric key**: services verify with the main server's public key and can't mint anything. User tokens the main server mints use the same key. GoTrue's own JWTs use a shared secret today; its asymmetric signing keys, if the deployed version has them, would take that secret out of the services as well.

### Before the split: the same client, in-process

In step 4 (§10), while everything is still one process, each client has an **in-process implementation**: `ForgeClient` calls `ForgeService` directly, same signatures, same principal. Every cross-module call already goes through the client then; extracting Forge only swaps in the NATS implementation — no caller changes.

### Example: Code Workspace asks for a build

1. The extension: `POST /api/code-workspaces/:rid/builds { branch, commit, transform }` with the session's token — a **public** call → the main server's proxy → Code Workspace.
2. Code Workspace: read on the workspace (Gatekeeper, in-process); the commit's check run.
   - **Passed and published** → `await this.forge.getRecipe(principal, { …the commit, the transform })` for its outputs, then `await this.forge.createBuild(principal, { branch, target })`. Forge's handler checks write on the targets as the user and creates the build.
   - **Still running** → a build request, waiting on that check run, in `code_workspace`. When the check publishes (`CIService.finish`), the same `this.forge.createBuild(…)` — the client gets a token for that user from the main server, the request's own may have expired.
   - **Failed** → the request fails with the check's reason; Forge is never called.
3. Code Workspace returns the request — waiting, or its build — for the extension to follow.

## 9. What stays as it is

- **The executors**: Code Workspace worker, ForgeAgent, Data Connection worker, System worker — still the only Docker / heavy-I/O processes, still without database access. Each talks to its own service's internal API instead of the main server's; the system worker calls each service's sweep.
- **Authentication**: GoTrue JWTs verified locally by every server (the shared kernel).
- **Gatekeeper's model**: ranks, roles, inheritance through the tree, RLS as the default check, `@SecurityGate` and `assert` beside it.
- **Lockstep**: one repository, one release; a service's API to another is versioned only by the release.

## 10. Order

Each step lands on its own and leaves Quarry working; the services only become separate processes at step 5.

1. **Roles in the monolith.** Each module's repositories use its own `<module>_service` / `<module>_user` roles (§5), with the restrictive Library policies and narrowed grants. Proves the permission model with no network change. Settles §5's open point.
2. **The shared kernel package.** Move Auth, IAM read, Gatekeeper read, Library, Realtime emit, the audit writer and the durable-queue infra into it; the server imports it.
3. **Audit through the outbox.** Audit events instead of direct inserts; Audit consumes them (still in the monolith).
4. **Cross-module calls as protocols, still in one process.** Each service's contracts (`<Domain>.Microservice.Calls`) and its client, with the **in-process implementation** (§8); every cross-module call goes through the clients. Forge's output commit (§7) as outbox + idempotent commit + "committed"; publishing as two idempotent calls; Keychain decrypting for a run.
5. **Extract, one at a time:** Keychain → Catalog → Forge → Code Workspace → Data Connection → Audit. Each extraction moves a module and its executor's internal API into a new process, connects it to NATS, and swaps its client to the NATS implementation; nothing about its behaviour changes. (NATS joins the infrastructure with the first extraction.)
6. **Later:** syncs as Forge jobs.

**As built, the order differs** (the phases below): step 4 was skipped — the clients went straight to NATS in phase 2, with no in-process implementation first; the extractions ran Catalog (phase 1) → Data Connection (phase 2, before Forge, on purpose) → Forge (phase 3); Keychain stays in the main server (phase 2, item 5); Forge's output commit is a call inside its transaction, not the outbox protocol (phase 3). Next: Code Workspaces.

## Phase 1 — the kernel and Catalog (built 2026-11-01, branch `split/phase-1`)

Steps 1, 3 and Catalog's part of 5, ahead of the rest: Catalog runs as a service of its own; Data Connection, Code Workspaces and Forge are paused — they call Catalog in-process today and come back as services in phase 2, with the microservice-calls framework (§8), which phase 1 doesn't need: nothing calls Catalog service-to-service yet, and the main server never calls it either (browsers through the proxy; the platform's data through the shared kernel; audit through the outbox).

**As built**

| Part | What | Where |
|---|---|---|
| **Roles** | `quarry_user` is now the privilege-less group every policy names; `main_user` (member) holds the grants it had — the main server switches to it; `catalog_service` (login) and `catalog_user` (member) for Catalog, with only Catalog's grants, the restrictive Library policies (`dataset`, new `folder`), and permissive policies of `catalog_service`'s own on Catalog's tables. Checked first in a scratch database: a member gets the group's policies, the group grants nothing, a restrictive policy per role holds | `migrations/foundations`, `migrations/catalog`, every schema's `GRANT … TO main_user` |
| **Packages** | **`@quarry/platform-kernel`** — the kernel: `auth/` (guard, verifier, principals), `db/` (pool, repositories, liveness, the migrator, service logins), `infra/` (queues, durable queues, storage), `http/` (health, request log, Zod pipe), the Identity, Library, Gatekeeper and Audit **modules**, `testing/` (the test database, for every package's tests). **`@quarry/catalog-server`** — `src/catalog/` (the Catalog module), `src/main.ts`, its module, its tests. **`@quarry/platform-server`** — the main server: `api.ts`, **all migrations** (`MIGRATIONS_FOLDER`), session tokens, the platform's controllers (Identity, Library, grants, audit), Keychain, Realtime, the proxy, the paused products. Each package imports itself and the others by package name (`@quarry/platform-kernel/db/pool`) — never `@/` across packages, which resolves into whichever package compiles the file | `platform/kernel`, `applications/catalog/server`, `platform/server` |
| **Per-process login** | `useDatabaseLogin({ url, userRole })` before the first query; the main server defaults to `DATABASE_URL` and `main_user`. The main server sets `catalog_service`'s password from `CATALOG_DATABASE_URL` after migrating — dev and tests; production creates the login with the infrastructure | `platform/kernel/db/pool.ts`, `platform/kernel/db/service-logins.ts` |
| **Catalog service** | Its own process: `CatalogMicroserviceModule` (Catalog plus the kernel modules: Identity, Library, Gatekeeper, Audit, infra), own port (`CATALOG_PORT`, 4010), own login. Waits for the main server's health — after migrations and the login. Doesn't bootstrap admins (it can't write `identity.user`) | `applications/catalog/server/src/main.ts`, `microservice.module.ts`; `npm run dev:catalog` |
| **Proxy** | The main server forwards `/api/datasets/**` to Catalog unchanged, bodies streamed, before Nest's parsers. Routes kept as they were — no `/api/catalog/` prefix yet | `platform/server/src/http/service-proxy.ts`, `platform/server/src/http/main-server.ts` |
| **Audit through the outbox** | `audit.record` messages, queued in the access's transaction; relayed after the request (`AuditRelayMiddleware`); consumed by the system worker; stored once (`event_id` unique) and acked by the main server. Users can't insert audit records any more | `shared/domain/Audit/{queue,durable-queue,api/internal}.ts`, `platform/kernel/services/Audit/*`, `platform/server/src/services/Audit/controllers/internal-http.controller.ts`, system worker `audit-record.processor.ts` |
| **Storage GC** | The system worker calls Catalog directly (`getCatalogApi()`, `CATALOG_URL`) | `shared/server/internal-api.ts` |
| **Paused** | Data Connection, Code Workspaces, Forge: out of `MainServerModule`, out of `npm run dev` (with their workers), out of the frontend's app list (routes kept), their tests excluded in `vitest.config.ts`. Code unchanged, but for imports: they still call Catalog in-process, now as `@quarry/catalog-server/catalog/…` — the server's one dependency on a service package, temporary, gone when they call Catalog's client in phase 2 | |

**Where it differs from the plan**

- **Realtime stays in the main server**, not the kernel: nothing in the kernel or Catalog emits yet. Its emit joins the kernel with the first service that does (phase 2).
- **Identity's whole service is in the kernel**, writes included: splitting it into reads and writes wasn't part of a pure move. What a service may write is decided by its database role — Catalog's can't write `identity`.
- **Keychain stays in the main server** for now — it doesn't depend on Catalog.
- **`main_user` still holds the paused products' grants** (and Catalog's): narrowing it is phase 2's, when those become services with roles of their own.

**Tests**

- `applications/catalog/server/test/catalog/roles.test.ts` — on Catalog's login: creates datasets and folders; refused another product's resource (`catalog_creates`), changing a folder or project (0 rows), writing `identity`, reaching `audit` or `keychain`; `catalog_service` reads its own and the platform's tables, nothing else, and can't write the Library.
- `applications/catalog/server/test/catalog/transaction-batches.test.ts` — on `CatalogHarness`: Catalog's modules on Catalog's login.
- `platform/server/test/audit/records.test.ts` — queued not stored; stored once however often delivered, and acked; nothing for a service principal.
- `platform/server/test/e2e/catalog-service.e2e.test.ts` — the main server in-process, **Catalog as a real separate process** (`applications/catalog/server/src/main.ts`, as `npm run dev:catalog` runs it): a user uploads a CSV through the main server's proxy, previews it, and the main server's Library lists it; an open queues its audit record from Catalog's transaction; a create where the user can't write is refused by Catalog. Run six times in a row, green; once, earlier, every proxied request came back 500 while Catalog's log showed 201/200 — not reproduced since, cause not found.
- `platform/server/test/architecture/security-gates.test.ts` scans every service module, the paused ones included; `platform/server/test/infra/durable-queues.test.ts` on `MainServerHarness`.
- `platform/server/test/architecture/package-boundaries.test.ts` — the kernel imports no server, service or product (and no `@/`); Catalog imports nothing of the main server's.

**To run it:** reset the dev database (the migrations changed in place); `.env` gains `CATALOG_DATABASE_URL`, `CATALOG_PORT`, `CATALOG_URL` (`.env.example`); `npm run dev` now starts the main server, Catalog, the system worker and the frontend.

## Phase 2 — Data Connection, and microservice calls (built 2026-11-01, branch `split/phase-1`)

Data Connection before Forge: it uses the microservice-calls framework (§8) the same way Forge will, but its calls into Catalog are plain request–reply — create its output dataset, open a run's transaction, register the files, commit or abort — with nothing to make atomic across the two. So the framework is proven before Forge's output-commit protocol (§7), which is phase 3's.

1. **The microservice-calls framework** (§8): NATS in the dev infrastructure; `Catalog.Microservice.Calls` with Data Connection's calls (`createDataset`, `get`, `transaction.open`, `registerChanges`, `commit`, `abort`); `createMicroserviceClient` and an injectable `CatalogClient`; `@MicroserviceCall` on Catalog's handlers, with the guard; service tokens minted by the main server, asymmetric.
2. **`@quarry/data-connection-server`** — sources, syncs, sync runs; roles `data_connection_service` / `data_connection_user`, Library writes restricted to `source` and new folders. Its output datasets are created by Catalog through the client, as the user — its role can't insert a dataset.
3. **Its executors** — the Data Connection worker calls the new service's internal API; the system worker's sync reaper and schedule reconcile too.
4. **Realtime's emit into the kernel** — sync runs are announced live. The gateway stays in the main server and authorizes a source's channel by reading `data_connection.source`.
5. **Keychain stays in the main server** (decided 2026-11-01): it serves one microservice call, `Keychain.Microservice.getEncryptedBlob`, to Data Connection; the worker keeps decrypting with `QUARRY_ENCRYPTION_KEY`. Keychain as its own service — decrypting for an authorized run, the key out of the worker — is a later, small phase of its own: a move plus that one call.
6. **Back**: the Data Connection app, its worker in `npm run dev`, its tests (on the client), the source-probe end-to-end test.

**Route prefixes** (decided 2026-11-01): **one per service** — `/api/catalog/…`, `/api/data-connection/…`, later `/api/forge/…`, `/api/code-workspaces/…`; the main server's own routes stay at `/api/…`. The proxy forwards by prefix. The rename is in the shared `*.API` namespaces, which every TypeScript caller goes through; the one other caller is the Python transforms library's preview sample (`client.py`, `/api/datasets/{rid}/sample` → `/api/catalog/datasets/{rid}/sample`). Catalog moves to its prefix in this phase too.

**NATS** (decided 2026-11-01) carries the microservice calls: a `nats` container in docker-compose, started by `npm run infra`, `NATS_URL` in `.env`; each service a NestJS hybrid app on the NATS transport, in a queue group per service so one instance takes each call.

**As built**

| Part | What | Where |
|---|---|---|
| **NATS** | `nats` in docker-compose (`npm run infra`), `NATS_URL`. Each server a hybrid app (`connectMicroserviceCalls(app, service)`), its service's queue group | `platform/kernel/microservice/microservice-calls.module.ts` |
| **Contracts** | `Foundations.MicroserviceCall` (the message: service token, who it acts as, the request; failures as HTTP statuses); `Catalog.Microservice`, `Keychain.Microservice`, `Identity.Microservice` — each call `PATTERN`, `Request`, `Response`, and `Calls` by method name | `shared/domain/Foundations/MicroserviceCall.ts`, `shared/domain/{Catalog,Keychain,Identity}/microservice.ts` |
| **Clients** | `createMicroserviceClient(calls)` → `CatalogClient`, `KeychainClient`, `IdentityClient`, injected like services: `this.catalog.openTransaction(principal, request)`. `MicroserviceCaller` attaches the service token and who it acts as — the request's own token for its user (`RequestIdentity`, set by `AuthGuard`), a token the main server mints for a delegate or a user outside their request (`identity.mint-user-token`, reused while it lasts), nothing for the service itself — and rethrows a refusal as the exception the callee threw (`NotFoundException`, …) | `platform/kernel/microservice/{microservice-client,microservice-caller,clients}.ts`, `auth/request-identity.ts` |
| **Handlers** | `@MicroserviceCall(definition, { from })` on a controller method that gets `(principal, request)`; `MicroserviceCallReceiver` checks the service token and `from` (401 / 403), resolves the principal (the user's token verified as on HTTP; a delegate; the calling service as `SELF`), parses the request, and runs the handler with that user as the request identity. No HTTP route | `platform/kernel/microservice/{microservice-call.decorator,microservice-call-receiver}.ts` |
| **Service tokens** | EdDSA JWTs, `sub` the service, 1 h. The main server signs them (`QUARRY_SERVICE_TOKEN_PRIVATE_KEY`, it alone) at `POST /api/internal/service-tokens`, for the service whose secret (`QUARRY_SERVICE_SECRET_<SERVICE>`) matches; everyone verifies with `QUARRY_SERVICE_TOKEN_PUBLIC_KEY`. HTTP, not a call: a service needs its token before its first call | `platform/kernel/microservice/service-tokens.ts`, `platform/server/src/auth/service-tokens.controller.ts` |
| **Subjects' namespace** | `QUARRY_MICROSERVICE_CALLS_NAMESPACE` prefixes every subject; tests set their test database's name — a dev server on the same NATS (same queue group) once took a test's calls and answered from the dev database | `platform/kernel/microservice/subjects.ts` |
| **Served** | Catalog: `createDataset`, `get`, `openTransaction`, `registerChanges`, `commitTransaction`, `abortTransaction`, `from: ['data-connection']`. The main server: `keychain.get-encrypted-blob`, `identity.mint-user-token` | `applications/catalog/server/src/microservice.controller.ts`, `platform/server/src/services/{Keychain,Identity}/controllers/microservice-calls.controller.ts` |
| **`@quarry/data-connection-server`** | The module moved, since split into `src/{source,sync,sync-run}/`, its calls through `CatalogClient` and `KeychainClient`; `/api/data-connection/…`; port `DATA_CONNECTION_PORT` (4020), login `DATA_CONNECTION_DATABASE_URL` — roles `data_connection_service` / `data_connection_user`, Library writes restricted to `source` and new folders | `applications/data-connection/server`, `migrations/data_connection/001_initial.sql` |
| **Realtime** | `RealtimeService` (emit) and a global `RealtimeModule` in the kernel; the gateway stays the main server's (`RealtimeGatewayModule`) | `platform/kernel/services/Realtime/`, `platform/server/src/services/Realtime/` |
| **Workers** | The Data Connection worker calls the service's internal API (`getDataConnectionApi()`, `DATA_CONNECTION_URL`) and waits for its health; the system worker's sync reaper and schedule reconcile too | `shared/server/internal-api.ts` |
| **Back** | `npm run dev` starts the main server, Catalog, Data Connection and its worker, the system worker, the frontend; Data Connection's app is listed again | root `package.json`, `frontend/src/shell/apps.ts` |

**Tests** — Data Connection's 8 files (113) on the service's own login, in-process, with **the main server and Catalog as processes** started once per run (`applications/data-connection/server/test/support/global-setup.ts`): every Catalog and Keychain call goes over NATS as in production, delegates' tokens minted by the main server. Platform-only fixtures (users, projects, grants, trashing a dataset) through the owner's connection; credentials and dataset versions through the main server's and Catalog's HTTP APIs as the user; audit records read from the outbox (no system worker in the tests). The source-probe end-to-end test serves Data Connection's HTTP API to a real worker process. The Catalog end-to-end test (server) now also covers the framework: a call as the user with a minted token, a delegate, a service cleaning up as itself, Gatekeeper refusing on Catalog's side, a caller not in `from` (403), an unsigned token (401). `repositories` and `package-boundaries` scan every package.

**Then:** phase 3 — Forge (below); phase 4 — Code Workspaces (publishing through `ForgeClient` and `CatalogClient`); Keychain's own phase; later, syncs as Forge jobs.

## Phase 3 — Forge (built 2026-11-01, branch `split/phase-1`)

**A port, as close to the monolith's code as the process boundary allows** (decided 2026-11-01: less to review). The files moved (`git mv`) from `platform/server/src/services/Forge/` to `applications/forge/server/src/services/forge/`, with the service's root (`main.ts`, `microservice.module.ts`, `microservice.controller.ts`) beside `services/`; what changed is each place Forge reached into another module in-process, now a microservice call of the same shape, and the wiring of a service of its own. **No output-commit protocol** (§7's outbox + "committed"): judged not worth it for the crash window it closes — see *Unverified* below.

**Then restructured** (2026-11-01, before the commit — Forge is the reference for a service's shape, AGENTS.md §11): one service per concept, one controller per audience. `services/forge/` (`ForgeService`: builds, and finishing jobs), `services/job/` (`JobService`: claim, heartbeat, the runtime's signed URLs; controllers `http`, `runtime-http` — `Forge.API.Runtime` — and `agent-http`, the ForgeAgent API), `services/recipe/` (`RecipeService`). The former `agent-api/` module is gone. Also changed then: a job's failure cancels its descendants by default (`Forge.Build.OnJobFailure`, column `on_job_failure`, replacing `abort_on_failure`); `Forge.Build.Plan.create` refuses a cycle; a repeated `finish` is a 409; Catalog's batch calls are keyed by dataset; read and upload passes are `Catalog.SignedUrl.Read` / `Write`; `gatekeeper.assertAll` and Catalog's `assertNotEmpty` validate a build. Details in [forge.md](forge.md) §4, §8.

**As built**

| Part | What | Where |
|---|---|---|
| **`@quarry/forge-server`** | `ForgeMicroserviceModule` (Forge plus the kernel modules), port `FORGE_PORT` (4030), login `FORGE_DATABASE_URL` — roles `forge_service` / `forge_user`, no Library resource types of its own; `npm run dev:forge-service`, in `npm run dev` | `applications/forge/server`, `migrations/forge/001_initial.sql` |
| **Catalog's calls** | `openTransactions` (`openings: Record<Dataset.Rid, Transaction.Opening>`, returns the transactions by dataset), `commitTransactions`, `abortTransactions` (`transactions: Record<Dataset.Rid, Transaction.Rid>`) — the batches: all in one Catalog transaction, as `openBatch` / `commitBatch` / `abortBatch` were — `assertNotEmpty`, `getSignedReadUrls`, `getSignedWriteUrl`, `registerFile`, all `from: ['forge']`; `createDataset` and `get` now also `from: ['forge']` | `shared/domain/Catalog/microservice.ts`, `applications/catalog/server/src/microservice.controller.ts` |
| **Call sites** | `CatalogService` / `TransactionService` → `CatalogClient`: `this.transaction.openBatch(principal, openings, branch)` → `this.catalog.openTransactions(principal, { openings, branch })`. The agent's calls act as `forge.agent` (`AGENT`, `Principal.SELF`), which Catalog gets as the calling service; the runtime's as the job's user | `services/forge/{forge.service.ts,repository/forge.repository.ts}`, `services/job/job.service.ts` |
| **Committing a job's outputs** | Where it was in `ForgeRepository.finishJob` — after the job is recorded succeeded, before its children are scheduled — but a call: Catalog commits in its own transaction, before Forge's commits | `services/forge/repository/forge.repository.ts` |
| **Job tokens** | `SessionTokens.mint(createdBy, 'forge-job')` → `IdentityClient.mintUserToken` — the main server mints the same token | `services/job/job.service.ts` |
| **Routes** | `/api/forge/{builds,jobs,recipes}/…` (`Forge.API`, users) and `/api/forge/jobs/:rid/…` (`Forge.API.Runtime`, the job's runtime), forwarded by the main server's proxy — the runtime still calls the main server. `/api/forge-agent/…` (`Forge.API.Agent`) served by Forge itself: the ForgeAgent calls `FORGE_URL` (`ForgeMicroserviceAPIClient`) | `shared/domain/Forge/api/{index,runtime,agent}.ts`, `platform/server/src/http/main-server.ts`, `applications/forge/agent/src/clients/forge-microservice-api.client.ts` |
| **Outbox sweep** | Forge registers `forge.run-job`, so it sweeps it: `/api/internal/durable-queues/sweep` on Forge too; the system worker's sweep calls the main server and Forge (`getForgeApi()`) | `microservice.module.ts`, system worker `durable-queue-sweep.processor.ts` |
| **The gateway** | `forge.get-build` (`Forge.Microservice`, `ForgeClient`), `from: ['main']`, called with the socket's own token (`RequestIdentity.run` around the channel check) — §7 | `platform/server/src/services/Realtime/realtime.gateway.ts`, `applications/forge/server/src/microservice.controller.ts` |
| **Back** | the Forge app in the frontend's list | `frontend/src/shell/apps.ts` |
| **Still paused** | Code Workspaces: it calls `ForgeService` in-process, now as `@quarry/forge-server/…` — as it calls Catalog (phase 1); its tests use Forge's harness by path. The ForgeAgent end-to-end test needs a workspace to build from, so it stays excluded until phase 4 | `platform/server/src/services/CodeWorkspace/`, `platform/server/test/e2e/forge-agent.e2e.test.ts` |

**Tests** — Forge's 9 files (72) moved to `applications/forge/server/test/`, on the service's own login, in-process, with the main server and Catalog as processes (the Data Connection pattern). The harness writes users, projects, grants and trashing through the owner's connection; its datasets' versions are a one-row CSV uploaded through Catalog's HTTP API (it was a fake file registered in-process — Forge isn't allowed Catalog's single-transaction calls); `signed-input-urls` checks that file's size and name. Test bodies otherwise unchanged but for the new call shapes (`catalog.get(user, { rid })`), `harness.trash` / `harness.view`, `harness.jobs` (`JobService`) beside `harness.forge`, and `harness.build(principal, rids, onJobFailure = 'cancel-descendants')`. The plan's pure functions are unit-tested in `shared/domain/Forge/tests/`. `repositories` and `package-boundaries` scan Forge (its `src/`; its tests reach Catalog's DuckDB to write real Parquet).

**Unverified — the commit window** (not fixed: the monolith's logic, ported). `finishJob` commits the outputs in Catalog, then commits its own transaction (job succeeded, children scheduled). If Forge's commit fails after Catalog's — a crash, a lost connection — the outputs are new versions but the job is still `running`. The agent retries `finish`; `commitTransactions` refuses the committed transactions (`_requireOpen`), so every retry fails — and with no reaper for Forge's leases yet, the job stays `running` until someone cancels the build. Nothing is lost or duplicated; the build never finishes though its outputs landed. Candidate fix if it matters: `commitBatch` skipping transactions already committed, as `abortBatch` skips finished ones — a repeated `finish` then completes. Data Connection's `complete` has a similar window (Catalog commits, then the run is marked).

**To run it:** reset the dev database (`forge/001_initial.sql` gained its roles); `.env` gains `FORGE_DATABASE_URL`, `FORGE_PORT`, `FORGE_URL`, `QUARRY_SERVICE_SECRET_FORGE` (`.env.example`); restart `npm run dev`, and a ForgeAgent with `FORGE_URL`.

## 11. Open questions

_Moot since §12, but for GoTrue's signing and the gateway's reach._

- **Each service's own secret** for requesting its service tokens — where it lives, how it's rotated.
- **GoTrue's signing**: whether the deployed GoTrue supports asymmetric JWT signing keys; until it does, every server verifying user JWTs holds `GOTRUE_JWT_SECRET`, which can mint them.
- **The gateway's reach.** It authorizes channels with Gatekeeper (sources, workspaces) and, for a build, a call to Forge (phase 3). Revisit if another domain's visibility stops being a Gatekeeper check.
- **§5's role membership** — verified in step 1.

## 12. Back to one process (2026-11-15)

**Why.** Idle, the seven CRUD processes took about 6 GB in dev (ts-node). The split was there for organization, not scaling: a CRUD server scales by running more copies of the whole server, and the work that needs isolation — Docker, Spark, DuckDB at scale, git — already runs in the executors. What the split was worth keeping is its boundaries: each application its own package, reached only through its facade, writing only its own schema.

**Decisions**

| Decision | Choice |
|---|---|
| Processes | **One server**, `platform/server`, with every application's module. The ForgeAgent, the Code Workspace worker and the job runtimes stay apart (the system worker too, until 2026-11-28) |
| Layout | Unchanged: `applications/<application>/microservice/` (the folder names stay for now), `platform/kernel`, `platform/server` |
| Calls between applications | **Direct injection of the application's facade** — `ForgeService`, `CatalogService`. No in-process client layer: in one process it would only forward |
| The boundary | Enforced, not a convention: each application's `src/index.ts` exports its module and its facade; other packages' tsconfig paths and its `package.json` `exports` map to that file alone; its Nest module exports the facade only; `package-boundaries.test.ts`. Sub-services are private behind the facade, which may forward to them for other applications (`ForgeService.publishRecipes`) |
| Database | **One pool on the owner's login.** Each application's database module names its roles — `defineDatabase({ user: 'forge_user', service: 'forge_service' })` — and every transaction switches to them (`SET LOCAL ROLE`); the platform's modules keep `main_user` and the owner. Postgres still refuses Forge writing `catalog.*`. `main_user`'s grants left over from before the split, on the products' tables, are gone |
| Transactions | A repository joins an open transaction only if it is the same application's, or the platform's (Library, the outbox); another application's — reached through its facade — opens its own, on its own roles, as the call over NATS did |

**As built**

| Part | What it is | Where |
|---|---|---|
| **`KernelModule`** | What every service's root repeated: queues and storage, `DurableModule.forRoot()`, the kernel's modules (Identity, Library, Gatekeeper, Keychain, Audit, Realtime), the auth guard, the request middleware, health, and `SweepModule`, which runs every `@Sweep` (the outbox's among them). Once per server; an application's tests import it beside the application | `platform/kernel/kernel.module.ts` |
| **Applications' modules** | Each controller is registered by the module that provides its service; `microservice.module.ts`, `main.ts` and `load-env.ts` are gone. Catalog, Forge, Code Workspaces and Lineage Explorer are one module each (`CatalogModule`, `ForgeModule`, `CodeWorkspaceModule`, `ExplorationModule`); Data Connection's root is `DataConnectionModule` (Source, Sync), Ontology's `OntologyModule` (ObjectType, LinkType, Holocron) | `applications/*/microservice/src/` |
| **Facades** | Catalog: `createDataset`, `get`, `getByReference`, `getOrCreateByReference`, `assertNotEmpty`, `getLatestTransactions`, `getSchemas`; `storage` is private. Forge: `getBuild`, `publishRecipes`; `recipes`, `staleness` and `jobs` are private. Data Connection, Code Workspaces, Lineage Explorer and Ontology offer other applications nothing | `catalog.service.ts`, `forge.service.ts` |
| **Who injects whom** | Forge → Catalog; Ontology → Catalog; Data Connection → Catalog, Forge, Keychain; Code Workspaces → Catalog, Forge; the realtime gateway → Forge. Acyclic | each application's module `imports` |
| **Keychain** | Its service, repository and module moved to the kernel, so Data Connection injects `KeychainService`; its controller stays the server's | `platform/kernel/services/Keychain/` |
| **The main server** | `MainServerModule` = `KernelModule`, the realtime gateway, the six applications, and the platform's controllers. One port (`PORT`, 4000), one migration run, no proxy; Ontology's index database migrates as its module starts (`TabularIndexDatabase.onModuleInit`) | `platform/server/src/{main-server.module,api}.ts` |
| **Gone** | `platform/kernel/microservice/` (clients, caller, receiver, service tokens, subjects), the `*.Microservice` contracts and `Foundations.MicroserviceCall`, the 15 handlers, `RequestIdentity` (it only carried a request's token to the next call), the service-token endpoint, the service proxy, `setServiceLogins`, NATS in docker-compose, each service's port, URL, login and secret in `.env` | |
| **Workers** | They call the one server: `api` (`QUARRY_SERVER_URL`) for every internal endpoint; the ForgeAgent's API at `QUARRY_SERVER_URL` too (it was `FORGE_URL`) | `shared/server/internal-api.ts`, `forge-microservice-api.client.ts` |
| **Dev** | `npm run dev` starts the server, the ForgeAgent, the Code Workspace worker and the frontend; `npm run infra` no NATS. One server under ts-node: about 810 MB, against about 6 GB for the seven | root `package.json` |

**Tests** — no processes started once per run any more. Each application's harness serves `KernelModule` and its application's module in the test's process, over HTTP on a free port (`startTestServer`, which sets `QUARRY_SERVER_URL`), so a test's HTTP calls — Catalog's uploads, Forge's builds, the ForgeAgent's claim — reach the same server. The platform's tests boot the whole `MainServerModule`, with Holocron's test index database (`ontology-index-test-env.ts`, now the kernel's). Changed with it: the roles test switches to `catalog_service` itself; Lineage Explorer's fixtures write lineage through the owner (`declareLineage`: a producer declares it inside its own transaction); Data Connection's credential tests read through `KeychainService`; the lineage-over-HTTP test moved to the platform's tests (`test/e2e/lineage.e2e.test.ts`), the Library's routes being the platform's; the Catalog end-to-end test of the proxy and NATS is gone.

**Unverified — found while merging, failing on `master` too:**
- Forge's `refuses a target nothing builds`: an `upstream` target nothing builds reaches `LineageRepository.walk` with no RIDs — `where rid in ()`, a syntax error — and answers 500, not 409.
- The ForgeAgent end-to-end tests (Code Workspaces, Data Connection): the runtime images (`quarry/*-runtime:dev`) predate the code they run; jobs fail on a response the runtime can't parse. Rebuilding them (`npm run build:*-runtime`) should be the fix.

**Still open:** the `microservice/` folder and package names; the platform's controllers living in the server while their services are the kernel's (a leftover of the split — in one process they could sit beside their services, and an application's test server would serve the platform's routes too); the Dockerfile, already stale before this (it copies `applications/data-connection/worker`).

**Since 2026-11-28: no system worker.** It ran housekeeping on timers and stored audit records, each by calling the server's `/api/internal/…`: a leftover of the split, when only the server could reach Postgres. Housekeeping is now the server's own sweeps (`@Sweep`, `SweepService` in `KernelModule`, [jobs.md](jobs.md) §4): `durable.sweep.outbox`, `code-workspace.sweep.check-runs`, `catalog.sweep.transactions` and `forge.sweep.silent-jobs`. Audit records are stored by `AuditRecordProcessor` in the kernel's Audit module. Gone with it: `platform/system-worker`, its `npm run dev` entry and compose service, and the internal endpoints only it called (the outbox, check-run and Lake GC sweeps, `audit/records`).

**Since 2026-12-02: no processes but the server.** The ForgeAgent, the Code Workspace worker, OS Environment's node and Data Connection's TypeScript runtime are gone. Everything that ran a container now asks Kubes, the server's module for Kubernetes ([kubes.md](kubes.md)): Forge's jobs (`RunJobProcessor`) and Code Workspace's checks (`RunCheckProcessor`) as Kubes jobs, IDE sessions and connector probes as Kubes environs; the IDE proxy runs in the server on its own port (4103). Their APIs and tokens went with them (`/api/forge-agent/…`, `FORGE_AGENT_TOKEN`, the OS Environment node token; `/api/internal/…` keeps one route, the durable queues' ack, with no caller). `npm run dev` is the server and the frontend.

**To run it:** `npm run dev:all`. A dev database migrated before doesn't need resetting — already-applied migrations are skipped; reset it for the removed grants to apply there. The per-service lines in `.env` are ignored and can go; `docker compose stop nats`.
