# Running Quarry

Use the [local setup](../../README.md#run-locally) for a new checkout. The
[system diagram and port map](../../ARCHITECTURE.md) describe the same installation.

## 1. What runs

- `npm run infra` starts the default [Compose services](../../docker-compose.yml). PostgreSQL hosts the
  workspace and GoTrue's separate auth database. Holocron has another PostgreSQL server. Redis supports
  queues and live events. SeaweedFS exposes an S3 endpoint and a one-shot service creates the bucket.
- `npm run dev` starts the NestJS server and the Vite frontend. Use `dev:server` or `dev:frontend` for
  either process alone. The server also hosts the IDE proxy, queue processors and scheduled work.
- [Kubes](kubes.md) starts pods on demand. A locally running server and a reachable database do not
  establish that connectors, checks, the IDE or Forge jobs can run.

## 2. Startup and diagnosis

| Symptom | First place to check |
| --- | --- |
| Server exits before listening | [Bootstrap](../../platform/server/src/api.ts) migrates the workspace. [Holocron](../../applications/ontology/microservice/src/services/holocron/object-database/tabular/tabular-index.database.ts) migrates the index during module initialization. Check both PostgreSQL services. |
| Browser loads but cannot sign in | [Vite](../../platform/frontend/vite.config.ts) sends `/auth-api` to GoTrue and `/api` and `/socket` to the server. Check the two targets independently. |
| API availability is unclear | `GET /api/health` executes a workspace database query. It does not probe storage, Redis, GoTrue or Kubernetes. |
| Uploads or previews fail | Check the bucket initialization and the server's `S3_ENDPOINT`. [DuckDB](../../platform/kernel/infra/duckdb.ts) loads `httpfs` for S3 access. |
| IDE or jobs fail while the UI works | Check the selected cluster, namespace, pod image availability and connectivity in both directions. See [runtime configuration](../../ARCHITECTURE.md#runtime-and-local-development). |

[Worktree setup](../../scripts/worktree.mjs) generates its own ports and uses the main checkout's
GoTrue instance. Use the URLs it prints. The defaults in [.env.example](../../.env.example) describe
a main checkout.
