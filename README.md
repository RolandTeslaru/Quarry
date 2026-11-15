# Quarry

A self-hosted data platform: connect source systems, land their data as versioned datasets, and (later) model it as an ontology people can operate on. One deployment is one workspace.

## Getting started

```bash
cp .env.example .env            # set QUARRY_BOOTSTRAP_ADMIN_EMAIL, and QUARRY_ENCRYPTION_KEY (openssl rand -hex 32)
npm install
npm run infra                   # postgres (+ the ontology's index) · redis · gotrue · seaweedfs (docker compose)
npm run dev                     # the server, the ForgeAgent, both workers, the frontend at http://localhost:5173
```

The first login with `QUARRY_BOOTSTRAP_ADMIN_EMAIL` becomes the workspace admin.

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

Three folders: **`platform/`** — the server and what every application stands on; **`applications/<application>/<part>`** — one folder per application, one package per part (its module, and each process it runs apart: a worker, an agent, a runtime); **`libraries/`** — code to import, nothing that runs on its own.

Quarry's CRUD backend is **one server process**. Each application's backend (`applications/<application>/microservice`) is a module the server loads; applications reach each other only through the facade their `src/index.ts` exports (`ForgeService`, `CatalogService`), and each writes only its own schema, on its own database roles ([architecture-split.md §12](docs/design/architecture-split.md#12-back-to-one-process-2026-11-15)). Anything that runs user code, Docker or a source system runs apart.

| Package | What |
|---|---|
| `platform/server` (`@quarry/platform-server`) | **The server** (NestJS), on `PORT` (4000): every application's module, plus the platform's own routes — identity, Library, grants, Keychain, audit's store — the realtime gateway and **all migrations** |
| `platform/kernel` (`@quarry/platform-kernel`) | The platform layer every application imports: auth, the database layer (one pool, roles per transaction), queues and storage, Identity / Library / Gatekeeper / Keychain / Audit / Realtime, and `KernelModule` |
| `platform/system-worker` | Housekeeping: storage GC, sweeps, storing audit records |
| `platform/frontend` | The web app (React/Vite): every application's UI on one shell, typed SDK stores, file-based routes |
| `applications/catalog/microservice` | Datasets, their storage and DuckDB — `CatalogService` for other applications |
| `applications/forge/microservice` | Recipes, builds and jobs, and the ForgeAgents' API — `ForgeService` for other applications |
| `applications/forge/agent` | The ForgeAgent: runs build jobs in containers, calling the server's ForgeAgent API |
| `applications/data-connection/{microservice,runtime}` | Sources and syncs, a sync running as a Forge build; the runtime that copies a source in a job's container |
| `applications/code-workspace/{microservice,worker,runtime,vscode-extension,transforms-python}` | Workspaces, Git and checks; IDE sessions and check runs (Docker); the runtime in a session or a job; the VS Code extension; the Python transforms library |
| `applications/lineage-explorer/microservice` | Saved lineage explorations |
| `applications/ontology/{microservice,holocron-runtime}` | Object and link types, and Holocron's index; the runtime that loads an index in a job's container |
| `libraries/shared` | Domain types + API contracts (zod), server helpers |
| `libraries/standard-ui` | Shared React components, theme styles, icons, and DialogSDK |
| `libraries/integrations` | One folder per external system (Postgres, …): source definition, credential template, runtime |

## Application logs

The API and workers use `System.log` from `@quarry/shared/server/system`.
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
- [Gatekeeper — authorization](docs/design/gatekeeper.md)
- [Keychain — credentials](docs/design/keychain.md)
- [Catalog — datasets](docs/design/catalog.md)
- [Data Connection — sources and syncs](docs/design/data-connection.md)
- [Research: Palantir Foundry's ontology](docs/research/palantir-foundry-ontology.md)
