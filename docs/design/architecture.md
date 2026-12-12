# Quarry — Architecture & File Structure

_Since 2026-11-15 Quarry runs as **one server** (`platform/server`) with every application's module, and since 2026-12-02 its containers run on Kubernetes through Kubes ([kubes.md](kubes.md)), with no workers or agents beside it; since 2026-12-04 each Forge job is driven by its application's runner through execs ([forge-runtimes.md](forge-runtimes.md)), and no `/api/internal/…` routes or `@Internal()` are left — the current shape, packages and boundaries are in [architecture-split.md §12](architecture-split.md#12-back-to-one-process-2026-11-15) and the [README](../../README.md). This draft predates the split and much since; [architecture-today.md](architecture-today.md) is the 2026-10-31 snapshot._

_Draft, 2026-10-13. Scope: layer 1 — Identity, Library, Gatekeeper, Keychain (credentials), Catalog (datasets), Data Connection (sources → syncs). Ontology, transforms and builds come later and aren't laid out here._

Related: [database.md](database.md) (all DDL) · [jobs.md](jobs.md) (queues) · [gatekeeper.md](gatekeeper.md) (authorization) · [keychain.md](keychain.md) (credentials) · [catalog.md](catalog.md) (datasets) · [data-connection.md](data-connection.md) (sources, syncs) · [research notes](../research/palantir-foundry-ontology.md).

---

## 1. Shape

**Three packages, three processes, one rule: only the server touches Postgres.** The server is the CRUD backend; the two workers are their own packages that never import it — they call the server's `/api/internal/…` endpoints (service token) for anything in the database, and do the I/O the server shouldn't: source systems and DuckDB (Data Connection worker), scheduling and queue relaying (system worker).

```mermaid
flowchart LR
    browser([Browser])
    server["<b>server</b><br/>CRUD API + /api/internal"]
    sync["<b>data-connection-worker</b><br/>syncs, source probes"]
    system["<b>system-worker</b><br/>outbox relay, GC, reaper, schedules"]

    pg[("Postgres<br/>one DB, schema per service")]
    redis[("Redis<br/>BullMQ")]
    s3[("S3 (SeaweedFS locally)<br/>Parquet files")]
    gotrue["GoTrue<br/>auth, own database"]
    sources[("Source systems<br/>customer DBs, SAP, …")]

    browser --> server
    browser -. login .-> gotrue
    server --> pg
    server --> redis
    server --> s3
    sync -- /api/internal --> server
    system -- /api/internal --> server
    sync --> redis
    system --> redis
    sync -- Parquet --> s3
    sync -- only process with access --> sources
```

| Container | Package | Database | Purpose |
|---|---|---|---|
| `server` | `platform/server` | **yes — the only one** | HTTP API (runs migrations on boot); the run lifecycle and housekeeping behind `/api/internal/…`; never talks to source systems |
| `data-connection-worker` | `applications/data-connection/worker` | no | Sync runs, connection tests, table exploration — the only container with network routes to sources and DuckDB; decrypts source credentials |
| `system-worker` | `platform/system-worker` | no | Housekeeping on a schedule: outbox relay, Lake GC, reaper, schedule reconcile |
| `postgres` | — | | All service schemas + GoTrue's `auth` |
| `redis` | — | | BullMQ only; disposable (rebuilt from Postgres on boot) |
| `gotrue` | — | | Authentication, JWTs |
| `seaweedfs` | — | | S3-compatible object storage for dataset files (`seaweedfs-init` creates the bucket) |

One image runs all three; docker compose picks each one's command. Each package's build contains only what it imports — a worker's `dist` has `shared` (+ `integrations` for the Data Connection worker) and itself, never server code.

### Why the workers are separate packages

- **Boundaries by construction** — a worker can't reach a repository, a transaction or a permission check, because it can't import them. Everything that changes Postgres goes through one place: the server.
- **Credentials** — stored encrypted in the server's database (Keychain); the server hands them on encrypted and the Data Connection worker decrypts them in memory for a run. Plain-text values never sit in Postgres or Redis.
- **Resources** — DuckDB `COPY` runs can take lots of memory and CPU; a large sync can't starve the API. Each worker gets its own memory limit and concurrency.
- **Network** — only the Data Connection worker needs a route to source systems. In a locked-down deployment, only it gets egress to customer databases.
- **Scaling and failure** — each scales on its own; a crashing driver kills one Data Connection worker, and BullMQ re-delivers or the reaper cleans up. Later the Data Connection worker is also the natural shape for a Data Connection **agent** inside a customer network: it already talks to the platform only over HTTP and Redis.

**Server ↔ worker contracts** live in `@quarry/shared`: `DataConnection.API.Internal` and `Catalog.API.Internal` (endpoints + axios clients), and the queue definitions. `/api/internal/…` routes are marked `@Internal()`: AuthGuard accepts only `QUARRY_INTERNAL_TOKEN` there — never a user's JWT — and the token opens nothing else.

Connection tests and table exploration also run in the Data Connection worker: the server loads and permission-checks the source, enqueues a short `source-probe` job carrying it, and waits for the result (request–reply, 15 s timeout).

---

## 2. Repository layout

```
Quarry/
├── package.json                  npm workspaces: packages/*
├── Dockerfile                    one image for server + both workers (Debian — DuckDB needs glibc)
├── docker-compose.yml            postgres · redis · gotrue · seaweedfs; server + workers under profile `app`
├── docker/postgres/init/         creates GoTrue's own database
├── .env.example
├── docs/
│   ├── design/                   architecture.md · database.md · gatekeeper.md · keychain.md · catalog.md · data-connection.md · jobs.md · ai-context.md
│   └── research/                 palantir-foundry-ontology.md
└── packages/
    ├── shared/                   @quarry/shared — domain types + API contracts, used by server and frontend
    ├── integrations/             @quarry/integrations — one folder per external system: definition.ts + runtime.ts
    ├── server/                   @quarry/platform-server — the CRUD backend; the only package with database access
    ├── applications/data-connection/worker/              @quarry/data-connection-worker — syncs + source probes (DuckDB, source credentials)
    ├── platform/system-worker/            @quarry/platform-system-worker — housekeeping on a schedule
    └── frontend/                 later
```

### `libraries/shared`

Domain models and API contracts only: zod schemas, branded IDs, RID types, request/response types, typed API client functions (axios). **No database, no NestJS, no Node-only imports** — the frontend imports it too.

Same layout as PretzelGraph's shared domain: **entity files are pure domain** (IDs, schemas, rules); **contracts live on the service namespace**: the HTTP surface in an `api/` folder (`<Service>.API`, grouped by entity — `Catalog.API.Dataset.Create.Request`, `Library.API.Resource.move(api, rid, req)`), and background-job contracts in a `queue/` folder (`<Service>.Queue` — `DataConnection.Queue.Sync.Definition`; see [jobs.md](jobs.md)). Each `<Service>.API` mirrors that service's controllers one-to-one. `Request` types are `z.input` (what a client sends, defaults optional); controllers receive the parsed `z.output`.

```
libraries/shared/
└── domain/
    ├── index.ts                  re-exports every service namespace
    ├── Foundations/
    │   ├── Rid.ts                Rid<S,T> type, Rid.create / parse / generateSchema / ofTypes, uuidv7
    │   ├── Queue.ts              Queue.Name (branded), Definition, define(), Options — the queue contract
    │   └── index.ts
    ├── Identity/
    │   ├── User.ts               User.Rid (ri.identity.main.user.<GoTrue id>), fromAuthId, WorkspaceRole, Schema
    │   ├── Group.ts              Group.Rid (ri.identity.main.group.<uuidv7>), createRid, Schema, Member
    │   ├── api/index.ts          Identity.API: Me, Users, Groups
    │   └── index.ts              namespace Identity { User, Group, API }
    ├── Library/
    │   ├── Resource.ts           Resource.Type, Rid, Base (shared fields), Name
    │   ├── Project.ts            Project.Rid, Schema
    │   ├── Folder.ts             Folder.Rid, Schema
    │   ├── api/                  Library.API: project.ts · folder.ts · resource.ts (get, path, children, rename, move, trash)
    │   └── index.ts
    ├── Keychain/
    │   ├── Credential.ts         Credential.Rid, Template (wire shape), Blob, Values, Encrypted, Schema
    │   ├── api/                  Keychain.API: credential.ts (listTemplates, list, create, get, updateValues, reveal)
    │   └── index.ts
    ├── Gatekeeper/
    │   ├── Role.ts               'discoverer' | 'viewer' | 'editor' | 'owner', RANK
    │   ├── Action.ts             'discover' | 'read' | 'write' | 'manage', MINIMUM_RANK, isAllowed
    │   ├── Grant.ts              Subject, Schema (keyed by resource + subject; no id)
    │   ├── api/                  Gatekeeper.API: grant.ts (list, put, revoke)
    │   └── index.ts
    ├── Catalog/
    │   ├── Dataset.ts            Dataset.Rid, Schema, View (the dataset at a sequence)
    │   ├── Transaction.ts        Transaction.Rid, Type, Status, Schema, File
    │   ├── ColumnSchema.ts       the dataset type system (string, long, decimal(p,s), …)
    │   ├── api/                  Catalog.API: dataset.ts (create, get, getView)
    │   ├── queue/                Catalog.Queue: LakeGc
    │   └── index.ts
    └── DataConnection/
        ├── Source.ts             Source.Rid, DefinitionId, Config, Schema (+ credentialRid), Definition (wire shape), Table
        ├── Sync.ts               Sync.Rid, Target, Mode, Schedule, Schema
        ├── SyncRun.ts            SyncRun.Id, Status, Trigger, Schema
        ├── api/                  DataConnection.API: source.ts (create, get, test, explore) · sync.ts (list, create, run, listRuns)
        ├── queue/                DataConnection.Queue: Sync, SourceProbe, SyncReaper
        └── index.ts
```

### `libraries/integrations`

One folder per external system — a source **definition** (`definition.ts`: metadata, capabilities, credential template, zod Config) next to its **credential template** (`credential.ts`) and **runtime** (`runtime.ts`: the live connection), plus `core/` contracts. Two entry points keep the credential boundary: `@quarry/integrations/definitions` (API-safe, imported by the API) and `@quarry/integrations/runtimes` (drivers, imported by the Data Connection worker only). Depends on `@quarry/shared`, zod and DuckDB — never on the server. Details: [data-connection.md §3](data-connection.md#3-source-definitions-and-runtimes).

### `platform/server`

```
platform/server/
├── migrations/                   .sql migrations, one folder per Postgres schema (run in this order)
│   ├── foundations/              001_initial.sql — the `foundations.rid` domain, needed by every other schema
│   ├── identity/                 001_initial.sql
│   ├── library/                  001_initial.sql
│   ├── gatekeeper/               001_initial.sql
│   ├── keychain/                 001_initial.sql
│   ├── catalog/                  001_initial.sql
│   └── data_connection/          001_initial.sql
└── src/
    ├── api.ts                    entry: NestFactory.create(MainServerModule)
    ├── main-server.module.ts     service modules + all controllers (incl. the /internal ones) + AuthGuard
    ├── load-env.ts
    │
    ├── auth/                     authentication → Principal
    │   ├── principal.ts          Principal = User | Delegate | Service; Principal.SELF(reason), Principal.onBehalfOf(userRid, via)
    │   ├── auth.guard.ts         verify GoTrue JWT locally, load identity.user (global APP_GUARD)
    │   ├── current-principal.ts  @CurrentPrincipal(), @Public(), @Internal() (service token only)
    │   └── gotrue.ts             GoTrue admin client (invites)
    │
    ├── db/                       database plumbing — no tables here
    │   ├── pool.ts               Kysely pool
    │   ├── transactional/        NestJS CLS, Repository<Tables>, @Transactional, @Repository.Operation and callbacks
    │   ├── table.ts              Table<RowSchema, Generated> helper; ReadOnly<Table>
    │   ├── errors.ts             catchDatabaseErrors → HTTP exceptions
    │   ├── migrator.ts           one Kysely Migrator per schema
    │   └── migrate.ts            CLI entry: run all migrations in order
    │
    ├── infra/                    clients for external systems
    │   ├── file-storage.ts       FileStorage: the bucket behind Storage.File — write-once objects by key (list, delete, deletePrefix)
    │   ├── redis.ts              ioredis connection
    │   └── queue.ts              QueueManager — the server only produces (add, request/reply, schedulers); see jobs.md
    │
    ├── http/                     zod.pipe.ts · health.controller.ts
    │
    └── services/                 one folder per service = one Postgres schema
        ├── Identity/
        ├── Library/
        ├── Gatekeeper/
        ├── Keychain/
        ├── Catalog/
        └── DataConnection/
```

Each service module (`*.module.ts`) registers **providers only** (services, repositories) and exports its public services; controllers are listed in `main-server.module.ts`. The server never consumes a queue, opens a source, or runs DuckDB.

### `applications/data-connection/worker` and `platform/system-worker`

```
applications/data-connection/worker/src/             NestJS app — @nestjs/bullmq processors + GET /health (port 4101)
├── main.ts           waits for the server, NestFactory.create(WorkerModule), listens on WORKER_PORT
├── worker.module.ts  BullModule (Redis), the two queues, HealthController, providers
├── processors.ts     SyncProcessor (one run: server start → runtime open/read/close → describe Parquet → server
│                     complete / fail; concurrency 1) · SourceProbeProcessor (test, explore; concurrency 4)
└── infra.ts          env, server client, JobProcessor base, DuckDb, SourceRuntimes (decrypts credentials), describeParquet

platform/system-worker/src/                      NestJS app — GET /health on port 4102
├── main.ts
├── worker.module.ts  BullModule, its queues (+ sync, which it produces), HealthController
├── schedules.ts      Schedules — on boot: the repeating schedules, reconcile sync schedulers
├── processors/       one per job — each a server /internal call + the Redis part
│   ├── lake-gc.processor.ts · sync-reaper.processor.ts
└── infra.ts          env, server client, JobProcessor base
```

Both are NestJS apps like the server, but without controllers beyond `GET /health` — which checks Redis (503 within a second if it's unreachable) and is only for container probes; nothing else calls the workers. Both wait for the server's health check before starting. Their `infra.ts` files repeat a little plumbing (env, Redis options, `JobProcessor`) rather than share a package for it.

---

## 3. Services in detail

Naming follows Pretzel: `<name>.module.ts`, `.service.ts`, `.repository.ts`, `.db.ts` (database module: rows, tables, `toDomain`), `.processor.ts` (BullMQ consumer). A module's entry points sit in `controllers/`: `http.controller.ts` (public), `internal-http.controller.ts` (`/api/internal/…`, for the workers), `runtime-http.controller.ts`, `agent-http.controller.ts` — only those it has, registered by the module that provides its service; classes keep the module prefix (`CatalogController`, `CatalogInternalController`). Other applications aren't an audience: they inject the facade (AGENTS.md §10).

### Identity — schema `identity`

```
services/Identity/
├── identity.module.ts
├── identity.db.ts            IdentityDB: User.Row, Group.Row, GroupMember.Row, Tables, ReadTables
├── user.repository.ts
├── group.repository.ts
├── identity.service.ts       users (invite, deactivate, set admin), groups, membership
└── controllers/http.controller.ts  /api/me, /api/users, /api/groups
```

| Tables | `identity.user` · `identity.group` · `identity.group_member` |
|---|---|
| Foundation | Yes — every module may **read** these (via `IdentityDB.ReadTables`) |

### Library — schema `library`

```
services/Library/
├── library.module.ts
├── library.db.ts             LibraryDB: Resource.Row, ResourceAncestor.Row, Tables, ReadTables
├── resource.repository.ts    insert (every library row), get, open, children, path, move, rename, trash — exported for @EnsureResource
├── ensure-resource.ts          @EnsureResource('<type>') — a subtype's create method has ResourceRepository.insert write its library row first, joining its transaction (see §5)
├── library.service.ts        projects, folders, move, trash; @SecurityGate on each
└── controllers/http.controller.ts   /api/projects, /api/folders, /api/resources/:rid (+ /path, /children, /name, /move, /trash)
```

| Tables | `library.resource_type` · `library.resource` · `library.resource_ancestor` (+ triggers) |
|---|---|
| Foundation | Yes — every module may **read** `resource` and `resource_ancestor` |

### Gatekeeper — schema `gatekeeper`

```
services/Gatekeeper/
├── gatekeeper.module.ts      global module: every service injects GatekeeperService
├── gatekeeper.db.ts          GatekeeperDB: RoleGrant.Row, Tables
├── grant.repository.ts       effective ranks (calls gatekeeper.effective_ranks), grant, revoke, list
├── gatekeeper.service.ts     class GatekeeperService: rank, can, assert, filter, grant, revoke
├── security-gate.ts          @SecurityGate(action)
├── request-memo.ts           AsyncLocalStorage memo keyed (principal, rid, action)
├── epoch.listener.ts         LISTEN gatekeeper_epoch (for the deferred decision cache)
└── controllers/http.controller.ts   /api/resources/:rid/grants
```

| Tables | `gatekeeper.role` · `gatekeeper.role_grant` · `gatekeeper.epoch` (+ epoch triggers on foundation tables) |
|---|---|
| Foundation | No — nobody else reads grants; everyone calls `GatekeeperService` |

### Keychain — schema `keychain`

```
services/Keychain/
├── keychain.module.ts        KeychainService + KeychainRepository
├── controllers/http.controller.ts   /api/keychain/templates, /credentials, /:rid, /:rid/values, /:rid/reveal
├── keychain.service.ts       templates, list, create, get, updateValues, reveal (write); getEncryptedBlob (read — for Data Connection)
└── keychain.repository.ts    KeychainDB (rows) + create (library row + credential), get, list, setBlob
```

| Tables | `keychain.credential` |
|---|---|
| Encryption | `@quarry/shared/server/encryption.ts`, key `QUARRY_ENCRYPTION_KEY` — see [keychain.md](keychain.md) |

### Catalog — schema `catalog`

Sub-concepts get their own folder — `transaction/`, `outbox/` — so a service is namespaced the way the shared domain is.

```
services/Catalog/
├── catalog.module.ts
├── catalog.db.ts                 CatalogDB: Dataset/Branch/Transaction/TransactionChange/Outbox rows, Tables
├── catalog.service.ts            Catalog's entry point: create, get, view; outbox + Lake GC for /internal
├── controllers/http.controller.ts            /api/datasets, /:rid, /:rid/view
├── controllers/internal-http.controller.ts    system worker only: /api/internal/outbox, /lake-gc
├── dataset.repository.ts         create (library row + dataset + branch main), get
```

Beside it, its own module (`src/transaction/`, inside Catalog):

```
transaction/
├── transaction.module.ts         exports TransactionService only
├── transaction.service.ts        TransactionService, the way in: open → upload under Dataset.getStoragePrefix → registerChanges → commit / abort; resolveView; housekeeping
└── transaction.repository.ts     open, registerChanges, commit, abort, resolveView, housekeeping queries
```

| Tables | `catalog.dataset` · `catalog.branch` · `catalog.transaction` · `catalog.transaction_change` |
|---|---|
| File storage | `s3://datasets/{datasetRid}/{transactionRid}/data_N.parquet` (bucket `S3_BUCKET`) |
| Queues | `Catalog.Queue`: `LakeGc` (shared domain) |

### DataConnection — schema `data_connection`

```
applications/data-connection/microservice/src/
├── index.ts                        the entry other packages see: DataConnectionModule (it offers them nothing)
└── services/
    ├── data-connection/
    │   ├── data-connection.module.ts   the root: Source, Sync; a running sync job's runtime controller
    │   ├── data-connection.db.ts       DataConnectionDB: Source/Sync rows, Tables (data_connection_user / _service)
    │   ├── data-connection.service.ts  a running job's connection: its source and the credential, decrypted
    │   └── controllers/runtime-http.controller.ts   /api/data-connection/jobs/… — the job's token only
    ├── source/
    │   ├── source.module.ts            KeychainModule for credentials; its controller
    │   ├── source.service.ts           SourceService: create, get, open, list, credentialOf; probes
    │   ├── source-probes.ts            test, explore, preview against the source system
    │   ├── source.repository.ts        create (library row + source), get, open, list
    │   └── controllers/http.controller.ts   /api/data-connection/sources, /definitions, /:rid, /open, /test, /explore, …
    ├── sync/
    │   ├── sync.module.ts              CatalogModule for output datasets, ForgeModule for recipes; its controller
    │   ├── sync.service.ts             SyncService: create (output dataset, then publish), list
    │   ├── sync-definition.ts          the integration's sync definition; a new sync's config, validated
    │   ├── sync.repository.ts          create, get, listForSource
    │   └── controllers/http.controller.ts   /:rid/syncs
    └── publisher/
        └── publisher.service.ts        a source's enabled syncs → its recipes, through ForgeService.publishRecipes
```

| Tables | `data_connection.source` · `data_connection.sync` · `data_connection.sync_run` |
|---|---|
| Queues | `sync` (deduplicated by `sync:<syncRid>`) and `source-probe` → **data-connection-worker**; `sync-reaper` (repeatable) → **system-worker** |

The server only *produces* `sync` jobs (run now, and the cron schedulers it upserts on create); the Data Connection worker consumes them and calls back through `/internal`.

---

## 4. Where every table lives

| Postgres table | Owner service | DB module | Migrations |
|---|---|---|---|
| `identity.user` | Identity | `services/Identity/identity.db.ts` | `migrations/identity/` |
| `identity.group` | Identity | 〃 | 〃 |
| `identity.group_member` | Identity | 〃 | 〃 |
| `library.resource_type` | Library | `services/Library/library.db.ts` | `migrations/library/` |
| `library.resource` | Library | 〃 | 〃 |
| `library.resource_ancestor` | Library | 〃 | 〃 |
| `gatekeeper.role` | Gatekeeper | `services/Gatekeeper/gatekeeper.db.ts` | `migrations/gatekeeper/` |
| `gatekeeper.role_grant` | Gatekeeper | 〃 | 〃 |
| `gatekeeper.epoch` | Gatekeeper | 〃 | 〃 |
| `keychain.credential` | Keychain | `services/Keychain/keychain.repository.ts` (`KeychainDB`) | `migrations/keychain/` |
| `catalog.dataset` | Catalog | `applications/catalog/server/src/catalog/catalog.db.ts` | `migrations/catalog/` |
| `catalog.branch` | Catalog | 〃 | 〃 |
| `catalog.transaction` | Catalog | 〃 | 〃 |
| `catalog.transaction_change` | Catalog | 〃 | 〃 |
| `data_connection.source` | DataConnection | `applications/data-connection/server/src/data-connection.db.ts` | `migrations/data_connection/` |
| `data_connection.sync` | DataConnection | 〃 | 〃 |
| `data_connection.sync_run` | DataConnection | 〃 | 〃 |
| `auth.*` | GoTrue | — not ours | GoTrue's own |

The DDL for all of them is in [database.md](database.md).

---

## 5. Domain models vs rows

Two representations, as in Pretzel, joined by `toDomain`:

| | Domain model | Row |
|---|---|---|
| Lives in | `@quarry/shared` — `Dataset.Schema` | `@quarry/platform-server` — `CatalogDB.Dataset.Row` in `catalog.db.ts` |
| Shape | camelCase, what the API returns and the frontend renders | snake_case, column for column |
| Used by | services, controllers, frontend | repositories only |

### Foundations

```ts
// shared/domain/Foundations/Rid.ts
export namespace Foundations {
    type Uuid = `${string}-${string}-${string}-${string}-${string}`;

    export type Rid<S extends string = string, T extends string = string> = `ri.${S}.main.${T}.${Uuid}`;

    export namespace Rid {
        export const create = <S extends string, T extends string>(service: S, type: T) =>
            `ri.${service}.main.${type}.${uuidv7()}` as Rid<S, T>;

        export const generateSchema = <S extends string, T extends string>(service: S, type: T) =>
            z.string().regex(ridPattern(service, type)).transform((v) => v as Rid<S, T>);

        export const parse = (rid: Rid) => { /* → { service, instance, type, locator } */ };
    }
}
```

### Library resource — the shared fields

```ts
// shared/domain/Library/Resource.ts
export namespace Resource {
    export const Type = z.enum(['project', 'folder', 'dataset', 'source']);
    export type  Type = z.infer<typeof Type>;

    export type  Rid = Foundations.Rid<string, Type>;

    // What every resource has, whatever its type. Subtypes extend this.
    export const Base = z.object({
        rid:         z.string(),                       // narrowed by each subtype
        type:        Type,
        name:        z.string(),
        description: z.string().nullable(),
        parentRid:   z.string().nullable(),
        createdBy:   User.Rid.nullable(),               // null = the system
        createdAt:   z.coerce.date(),
        updatedAt:   z.coerce.date(),
        trashedAt:   z.coerce.date().nullable(),
    });
}
```

### A subtype — Dataset

```ts
// shared/domain/Dataset/Dataset.ts — pure domain: its own namespace, not under Catalog (the service)
export namespace Dataset {
    export type  Rid = Foundations.Rid<"catalog", "dataset">
    export const Rid = Foundations.Rid.generateSchema("catalog", "dataset")
    export const createRid = () => Foundations.Rid.create("catalog", "dataset")

    export const Schema = Resource.Base.extend({
        rid:           Rid,
        type:          z.literal("dataset"),
        parentRid:     Resource.Rid,
        lastSequence:  z.number().int(),
    })
    export type Schema = z.infer<typeof Schema>
}

// shared/domain/Catalog/api/dataset.ts — the HTTP surface, as Catalog.API.Dataset
export namespace Dataset {
    export namespace Create {
        export const Request  = z.object({ parentRid: ResourceD.Rid, name: ResourceD.Name, description: z.string().nullable().default(null) })
        export type  Request  = z.input<typeof Request>
        export const Response = z.object({ dataset: DatasetD.Schema })
        export type  Response = z.infer<typeof Response>
    }
    // Get, GetView …

    export async function create(api: AxiosInstance, req: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/datasets", req)
        return Create.Response.parse(data)
    }
}
```

The domain `Dataset` is the **library fields + the catalog fields**. The repository builds it by joining `library.resource` (foundation, read-only) with `catalog.dataset`.

### The DB module — rows and typed tables

```ts
// applications/catalog/server/src/catalog/catalog.db.ts — imports the domain's as `Dataset as DatasetD`:
// inside CatalogDB, a bare `Dataset` is CatalogDB.Dataset
export namespace CatalogDB {

    export namespace Dataset {
        export const Row = z.object({
            rid:  DatasetD.Rid,
            type: z.literal('dataset'),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row, latest: …) =>
            DatasetD.Schema.parse({ ...LibraryDB.Resource.toBase(resource), … });
    }

    // Transaction, TransactionFile, Branch — same pattern

    export interface Tables extends LibraryDB.ReadTables, IdentityDB.ReadTables {
        'catalog.dataset':          Table<typeof Dataset.Row>;
        'catalog.branch':           Table<typeof Branch.Row, 'created_at'>;
        'catalog.transaction':      Table<typeof Transaction.Row, 'started_at'>;
        'catalog.transaction_change': Table<typeof TransactionChange.Row>;
    }
}
```

### What a `*.db.ts` file holds

One per Postgres schema (the counterpart of PretzelCloud's `db/portal/index.ts`) — the only place that knows the schema's physical shape:

1. **Row schemas** — zod, snake_case, column for column; parse what Kysely returns.
2. **`toDomain` mappers** — row → shared domain model (`LibraryDB.Resource.toFolder`, …). Index-only tables (`resource_ancestor`) have rows but no `toDomain`.
3. **Table types** — `Tables` (own repositories: read + write) and, for foundation schemas, `ReadTables` (other services: read only).

NestJS CLS manages transactions across schemas. `@Repository.Operation` selects the acting PostgreSQL role and identity for repository calls (database.md §8).

All `*.db.ts` modules share the one pool in `db/pool.ts` — they differ only in TypeScript type.

`ReadTables` types foundation tables with `ColumnType<T, never, never>` — selecting compiles, inserting or updating doesn't. So `CatalogDB` can join `library.resource` but can't write it — except through **`@EnsureResource`**.

### Creating a resource subtype — `@EnsureResource`

A dataset (or source) is one thing split across two schemas: its `library.resource` row and its own row. **The owning service is the entry point** — `CatalogService.createDataset`, not Library — and its repository's create method declares the library row as part of it:

```ts
@Transactional()
@Repository.Operation()
@EnsureResource('dataset')                 // inserts library.resource first, in this same transaction
async create(principal: Principal, values: { rid, name, description, parentRid }) {
    await this.trx.insertInto('catalog.dataset')…     // the subtype's own rows
    return toDomain(dataset, this.resource);          // this.resource: the library row it just wrote, like this.trx
}
```

Both commit or neither (verified: a body that throws after both inserts leaves no library row). The SQL stays Library's: the decorator calls `ResourceRepository.insert` (the class injects it as `resources`; LibraryModule exports it), which joins the create's transaction; `@EnsureResource` must sit under `@Repository.Operation` (wrong order fails with a clear error), the method's second parameter must carry `rid, name, description, parentRid` (compile-time), and the parent must be live (404 otherwise). Projects and folders go to the same `ResourceRepository.insert`, from LibraryService. Liveness (`liveResources`, `isLive`) is infrastructure in `db/transactional/liveness.ts` — @Repository.Operation checks it before every method, so it can't be a repository call.

---

## 6. Layers and rules

```mermaid
flowchart LR
    controller[Controller] --> service[Service] --> repository[Repository] --> pg[("Postgres<br/>own schema + foundation reads")]
```

| Layer | Owns |
|---|---|
| **Controller** | zod in/out; builds the `Principal` |
| **Service** | `@SecurityGate`; business rules, orchestration; object storage, queues, events |
| **Repository** | `@Transactional()` selects the transaction. `@Repository.Operation` applies the first argument as its acting identity. The repository owns SQL for its schema and maps rows to domain objects. |

| Rule | Enforced by |
|---|---|
| `@SecurityGate` on services, `@Repository.Operation` on repositories, never both | Review; decorator target types |
| Trashed resources read as absent: `@Repository.Operation` 404s unless every top-level library-resource RID argument exists, isn't trashed, and has no trashed ancestor (one query, same transaction). Exempt a parameter with `@AllowTrashed()` (restore, purge, trash listing) | Runtime, detected by value (`Library.Resource.Rid` pattern) — so resources you act on are top-level parameters, payloads are objects |
| Names say what they hold: `rid`, `parentRid`, `datasetRid`, `sourceRid` — never `…Id` for a RID | Review |
| Service `@Transactional()` groups writes across applications. Repository `@Transactional()` joins that transaction or opens one for standalone calls. Await nested calls sequentially. | NestJS CLS `Required` propagation and Quarry’s principal scope |
| A repository touches only its own schema (+ foundation reads) | `Repository(CatalogDB)` typing |
| A schema with several entities has a `repository/` folder: one repository per entity, and a facade (`ForgeRepository`) that services use. The facade exposes, as a `Pick`, only the sub-repository methods that are a complete state change on their own (or reads); a write that must commit with another is a facade method, so the sub-repositories' calls join one transaction. Reads that may disagree for a moment are combined in the service | `test/architecture/repositories.test.ts` (sub-repositories imported only by their facade and module); `Pick` typing |
| Services import other services' **public services**, never their repositories or `.db.ts` | Lint (`eslint-plugin-boundaries` or `dependency-cruiser`) |
| Pass the caller's principal service → service → repository; background work for a user is a delegate; `Principal.SELF` only for system work | Review; greppable reasons |

### Allowed dependencies between services

```mermaid
flowchart LR
    dc[DataConnection] --> catalog[Catalog] --> gatekeeper[Gatekeeper] --> library[Library] --> identity[Identity]
    dc --> keychain[Keychain] --> gatekeeper
```

An arrow means "may import / call" — never the other way. On top of that, every service may **read** the foundation schemas' tables (`identity`, `library`), and everything may use `Foundations` (shared).

- **Identity** depends on nothing.
- **Library** reads Identity (`created_by`).
- **Gatekeeper** reads Library ancestry and Identity membership.
- **Keychain** uses Library (statements) and Gatekeeper.
- **Catalog** uses Library (statements) and Gatekeeper.
- **DataConnection** uses Library, Gatekeeper, `KeychainService` (`getEncryptedBlob` — a source's credential for the worker) and Catalog's `TransactionService` to write datasets.

No cycles: a service never depends on one to its right.

---

## 7. Walkthrough: running a sync

| Step | Where | Runs as |
|---|---|---|
| `POST /api/sources/:rid/syncs/:syncRid/run` | `data-connection/controllers/http.controller.ts` → AuthGuard builds `Principal.User` | user |
| Check `write` on the source and on the output dataset | `SyncService.run` (`@SecurityGate('write')` on the source + explicit `assert` on the dataset) | user |
| Enqueue `DataConnection.Queue.Sync` (deduplicated by `syncRid`) | `SyncService` via `QueueManager.add` (`infra/queue.ts`) | — |
| **— data-connection-worker** (`applications/data-connection/worker`) **picks up the job** | `SyncProcessor` (`src/processors.ts`) | no principal — it has no database |
| `POST /api/internal/sync-runs` | server: `SyncRunInternalController` (`sync-run/controllers/internal-http.controller.ts`) → `SyncRunService.start`; AuthGuard checks the service token | `SELF('sync.start')` loads the sync — only now is it known who the run acts for |
| Decide the actor | `Principal.onBehalfOf(job.triggeredBy ?? sync.created_by, 'sync:<syncRid>')` | **delegate** of whoever pressed run (manual) or the sync's creator (scheduled) |
| Insert `sync_run` (unique running per sync) | `repository.run.start` | delegate |
| Open dataset transaction — Gatekeeper checks `write` on the dataset **as that user** | `TransactionService.open` (`@SecurityGate('write')`) → `TransactionRepository.open` | delegate (`started_by` = the user) |
| Decrypt credential, `COPY (SELECT …) TO s3://…`; heartbeat every 30 s | Data Connection worker: `SourceRuntimes` (`src/infra.ts`) + `integrations/Postgres/runtime.ts` | — |
| `POST …/:runRid/complete`: list the prefix, register files + schema, commit | server: `SyncRunService.complete` → `TransactionService.registerChanges` / `commit` | delegate |
| Mark run succeeded with its `state_to` | `repository.run.succeed` | delegate |

On failure the Data Connection worker calls `POST …/:runRid/fail`: the server aborts the transaction and marks the run failed — as `SELF`, so cleanup succeeds even if the user lost access mid-run; Lake GC later removes the orphaned files. If the Data Connection worker dies mid-run, the system worker's reaper (`POST /internal/sync-runs/reap`) does the same for runs stuck in `running`.

---

## 8. Not in this layout yet

- **Ontology** (object types, links, edits, index) — the next layer, after transforms.
- **Transforms / builds / lineage** — and the Python transform runtime they probably need.
- **Frontend.**
- **Markings** (mandatory controls) — wait for lineage.
- **Audit log** — designed in [audit.md](audit.md).
