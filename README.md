# Quarry

A self-hosted data platform: connect source systems, land their data as versioned datasets, and (later) model it as an ontology people can operate on. One deployment is one workspace.

## Getting started

```bash
cp .env.example .env            # set QUARRY_BOOTSTRAP_ADMIN_EMAIL, and QUARRY_ENCRYPTION_KEY (openssl rand -hex 32)
npm install
npm run infra                   # postgres (+ the ontology's index) · redis · gotrue · seaweedfs (docker compose)
npm run dev                     # the server and the frontend at http://localhost:5173
```

The first login with `QUARRY_BOOTSTRAP_ADMIN_EMAIL` becomes the workspace admin.

Everything Quarry runs in a container (builds, checks, IDE sessions, connector probes) runs on Kubernetes, through Kubes ([kubes.md](docs/design/kubes.md)). Locally: Docker Desktop → Settings → Kubernetes → Enable (kubeadm), then build the images pods run (`images/`): `npm run build:code-workspace-ide`, `npm run build:python-transforms`.

Open [http://localhost:5173](http://localhost:5173), create an account with that email,
then create a project. Add a PostgreSQL credential in Keychain, connect a source
inside the project, and create a sync from a table or SQL query. Run it to inspect
its history and the output dataset's versions, schema, and file list.

To run only the frontend (the server must run separately):

```bash
npm run dev:frontend
```

The frontend proxies API and authentication requests to `QUARRY_SERVER_URL` and
`GOTRUE_URL` from the root `.env`. See [frontend setup](platform/frontend/README.md)
for its structure, build commands, and deployment configuration.

Three folders: **`platform/`** — the server and what every application stands on; **`applications/<application>/<part>`** — one folder per application, one package per part (its module, and what it runs in a container: a runtime, an extension); **`libraries/`** — code to import, nothing that runs on its own.

Quarry's CRUD backend is **one server process**. Each application's backend (`applications/<application>/microservice`) is a module the server loads; applications reach each other only through the facade their `src/index.ts` exports (`ForgeService`, `CatalogService`), and each writes only its own schema, on its own database roles ([architecture-split.md §12](docs/design/architecture-split.md#12-back-to-one-process-2026-11-15)). Anything that runs user code or reaches a source system runs in a pod on Kubernetes, which the server starts through Kubes.

| Package | What |
|---|---|
| `platform/server` (`@quarry/platform-server`) | **The server** (NestJS), on `PORT` (4000): every application's module, plus the platform's own routes — identity, Library, grants, Keychain, audit's store — the realtime gateway and **all migrations** |
| `platform/kernel` (`@quarry/platform-kernel`) | The platform layer every application imports: auth, the database layer (one pool, roles per transaction), queues and storage, Identity / Library / Gatekeeper / Keychain / Audit / Realtime, and `KernelModule` |
| `platform/frontend` | The web app (React/Vite): every application's UI on one shell, typed SDK stores, file-based routes |
| `applications/catalog/microservice` | Datasets, their storage and DuckDB — `CatalogService` for other applications |
| `applications/forge/microservice` | Recipes, builds and jobs, each job run in a Kubes job (`RunJobProcessor`) — `ForgeService` for other applications |
| `applications/kubes/microservice` | Kubes: containers on Kubernetes for the other applications — environs (kept, asleep when idle) and jobs — `KubesService` |
| `applications/data-connection/microservice` | Sources and syncs (each published as a Forge recipe, run by its job runner from the connector's template), and probes in Kubes jobs |
| `applications/code-workspace/{microservice,vscode-extension}` | Workspaces, Git and checks; IDE sessions and check runs on Kubes, the IDE proxy, and the runner of transforms' Forge jobs; the VS Code extension (previews included) |
| `applications/lineage-explorer/microservice` | Saved lineage explorations |
| `applications/ontology/microservice` | Object and link types, and Holocron's index (its generation jobs' runner) |
| `libraries/shared` | Domain types + API contracts (zod), server helpers |
| `libraries/quarry-python` | The `quarry` Python package baked into `python-transforms`: `quarry.transforms` (run, preview, manifest), `quarry.data_connection` (connector syncs and probes) and `quarry.holocron` (generations) |
| `repository-templates/` | Repository templates: the Python workspace's, and each Data Connection connector's (`data-connectors/<id>`) |
| `images/{python-transforms,code-workspace-ide}` | The images Kubes pods run |
| `libraries/standard-ui` | Shared React components, theme styles, icons, and DialogSDK |
| `libraries/integrations` | One folder per external system (Postgres, …): source definition and credential template |

## Quarry over MCP

Connect a Streamable HTTP client to `$QUARRY_SERVER_URL/api/mcp` (locally
`http://localhost:4000/api/mcp`). Send `Authorization: Bearer <session-access-token>`
with each request. Use the access token from your current Quarry session and
refresh it through the normal sign-in flow when it expires. Each tool runs with
your existing workspace permissions. Only give this token to a client you trust
with that access.

Each handle belongs to the member who opened the resource and expires 30 minutes
after opening. Multiple resources can stay open at once. Each call checks access.

### Library

1. Call `quarry_library_list_projects` with `{}` to get the projects visible to that member.
2. Call `quarry_library_open` with `{"reference":"/Sales/Analytics"}` or pass a project
   or folder RID in `reference`. It records the visit under `mcp` and returns the
   name, type, description and a short handle bound to the resolved RID.
3. Call `quarry_library_list_children` with `{"handle":"<handle>"}` to list immediate
   children. To descend into a folder, open its path or RID and use the new handle.

### Dataset Preview

Call `quarry_dataset_open` with `{"reference":"/Sales/Analytics/orders"}` or a dataset
RID in `reference`. The handle follows the latest commit. To pin a handle to one
version, open with `{"reference":"/Sales/Analytics/orders","sequence":3}`.
The result includes the selected `sequence`, the latest `lastSequence`, name,
description, schema, file count and row count when known.

- `quarry_dataset_list_versions` returns committed versions newest first, with
  commit times, transaction types, file additions and schema changes. Use
  `nextOffset` as `offset` to continue. Open two listed sequences to compare
  their schemas and use their handles to compare rows, files or statistics.
- `quarry_dataset_preview` returns the first rows in schema column order. A pinned
  handle always reads its version. On a handle following latest, pass `sequence`
  to preview a committed version for one call.
- `quarry_dataset_get_column_stats` scans the selected version for row count, nulls
  and approximate distinct values per column. This reads the whole table.
- `quarry_dataset_list_files` lists the selected version's files by logical path.
  Use this when the schema is null and there are files. Pass `nextOffset` as
  `offset` for the next page.
- `quarry_dataset_preview_file` takes the file's `path` from that listing and reads
  the selected version. CSV and Parquet return rows. JSON returns up to 8,000
  characters and a `truncated` flag.

Both row previews accept `limit` from 1 to 100 and default to 10.

## Application logs

The server uses `System.log` from `@quarry/shared/server/system`.
Each process sets its name at startup; services use `System.log.withContext('ServiceName')`.
The logger writes colored console output with a timestamp, level, process name, and service context.
Calls accept optional metadata; a numeric `ms` field renders as a trailing duration.
Keep credentials and request authorization headers out of log messages and metadata.

Set `LOG_LEVEL` to `debug`, `info` (default), `warning`, or `error`.
Set `LOG_TIMESTAMPS=false` when the collector adds timestamps, or `LOG_APP_NAME`
to override the process name. These settings also pass through Docker Compose.
Nest's framework messages retain its default logger and are separate from `LOG_LEVEL`.

## Docs

- [Code-writing guidelines](AGENTS.md)
- [Architecture & file structure](docs/design/architecture.md)
- [Database design](docs/design/database.md)
- [Jobs & queues](docs/design/jobs.md)
- [Kubes — containers on Kubernetes](docs/design/kubes.md)
- [Gatekeeper — authorization](docs/design/gatekeeper.md)
- [Keychain — credentials](docs/design/keychain.md)
- [Catalog — datasets](docs/design/catalog.md)
- [Data Connection — sources and syncs](docs/design/data-connection.md)
- [Research: Palantir Foundry's ontology](docs/research/palantir-foundry-ontology.md)
