# Quarry architecture

One deployment hosts one workspace. Quarry's applications share a React shell and a single NestJS server.
The server owns the workspace database and runs the queue processors. It uses Kubernetes to run user
code, connect to external systems and build ontology indexes.

```mermaid
flowchart LR
    Web["Quarry web app"] -->|Sign in| Auth["GoTrue"]
    Web -->|API and WebSocket| Server["Quarry server"]
    Server -->|Resources, versions, builds| DB[("Workspace PostgreSQL")]
    Server -->|Queues and live events| Redis[("Redis")]
    Server -->|Files and previews| Storage[("S3-compatible storage")]
    Server -->|Kubes| Pods["Kubernetes pods"]
    Pods -->|Signed file URLs| Storage
    Pods -->|Connectors| Sources["External systems"]
    Server -->|Holocron| Index[("Index PostgreSQL")]
    Pods -->|Load an index generation| Index
```

## From a resource to a page

A [Library resource](libraries/shared/domain/Library/Resource.ts) has a stable resource identifier (RID),
a name and a place in the project tree. Renaming or moving it changes its path while its RID stays the same.
Library owns those common fields. Applications store their own data under the same RID.

Opening a dataset illustrates how the pieces connect.

1. The [app registry](platform/frontend/src/routes/shell.layout/components/apps.ts) maps the resource type
   to Dataset Viewer. The [route](platform/frontend/src/apps/datasets/routes/$rid.tsx) prefetches metadata
   on hover. Entering the page calls `open`, which records the visit and returns the dataset and latest version.
2. The [Datasets SDK](platform/frontend/src/SDKs/DatasetsSDK/actions/dataset.ts) stores the dataset by RID
   and seeds the corresponding queries. The viewer can request a particular version, row preview or column
   statistics independently. TanStack Query manages request state. Feature SDKs use Zustand for shared state.
3. On the server, [Datasets](applications/datasets/microservice/src/dataset.service.ts) combines the files
   Catalog resolves for that version with the schema in effect at that point. The server uses
   [DuckDB](platform/kernel/infra/duckdb.ts) to read files from object storage for previews and statistics.

The browser signs in through GoTrue. The [auth guard](platform/kernel/auth/auth.guard.ts) passes the bearer
token to Identity, which verifies it and resolves an active workspace member. [Gatekeeper](platform/kernel/services/Gatekeeper)
checks actions against grants to users and groups, including grants inherited from parent folders and projects.
PostgreSQL row-level security also applies to queries.

## From a source to a dataset version

A **source** describes how to reach an external system. A **sync** selects what to copy and where the result
belongs. Connection tests and source browsing use a [probe](applications/data-connection/microservice/src/services/probe/probe.service.ts)
in a reusable Kubernetes environment for that connector template and version.

[Creating a sync](applications/data-connection/microservice/src/services/sync/sync.service.ts) creates its
output dataset, saves the sync and publishes the source's enabled syncs to Forge in a single database
transaction. The new dataset is empty until a build writes it.

### What Forge coordinates

Applications publish [recipes](libraries/shared/domain/Forge/Recipe.ts). Each recipe identifies a producer,
the resources it needs, the resources it writes, its runtime configuration and compute requirements.
A producer publishes a new set of recipes for a branch. Forge updates the current recipe for each output
and records the dependencies of dataset outputs in Library.

| Publisher | Recipe | What its runner does |
| --- | --- | --- |
| [Data Connection](applications/data-connection/microservice/src/services/publisher/publisher.service.ts) | An enabled sync | Executes the connector with the source connection and writes the output dataset |
| [Code Workspaces](applications/code-workspace/microservice/src/services/publisher/publisher.service.ts) | A transform from a passing check run | Checks out the recorded commit, prepares dependencies and runs the Python transform |
| [Holocron](applications/holocron/microservice/src/services/pipeline/pipeline.service.ts) | An object type's index generation | Loads the merged dataset into a new index table |

[Forge](applications/forge/microservice/src/forge.service.ts) starts with the resources requested for a
**build**. Builds currently run on `main`. A target can select just the resources' own recipes, include their
upstream dependencies, or follow the paths from specified input datasets to the targets.

Forge constructs a [dependency graph](libraries/shared/domain/Forge/helpers.ts) and checks permissions.
Unless the build is forced, it selects [stale datasets](applications/forge/microservice/src/services/staleness/staleness.service.ts)
and their dependents within the plan. A dataset can be stale because it has never been built, its computation
changed or an input version advanced. A build with no work succeeds immediately.

The **Run** button on a [sync](platform/frontend/src/SDKs/DataConnectionSDK/ui/SyncPanel.tsx) forces a build
of its output dataset. Changes in the external system are invisible to Forge until the connector reads them.
[Schedules](applications/forge/microservice/src/services/schedule/schedule.service.ts) can start builds on a
timer, when a dataset is updated or when a job successfully builds a dataset.

### What runs in a job

Forge creates one **job** per selected recipe, locks its outputs and queues jobs with no dependencies.
Independent jobs can run in parallel. When a job succeeds, Forge queues any children whose other parents
have also succeeded. A recipe with several outputs still runs as one job.

When a job is claimed, Forge pins its input dataset versions and issues a token scoped to the job's resources.
The [job processor](applications/forge/microservice/src/services/run-job/run-job.processor.ts) asks Kubes
for a Kubernetes Job and invokes the runner registered for the recipe's runtime. The runner directs the
process in the pod and reports its outcome to Forge.

For a sync or transform, the [dataset output middleware](applications/datasets/microservice/src/services/transaction/datasets-output.middleware.ts)
opens a Catalog transaction per output. The Python process requests signed URLs over standard input and
output, uploads the files directly to object storage and reports each completed upload. On success the server
commits the outputs together. A failed process leaves no committed version for that attempt.

### How versions work

A [Catalog transaction](platform/kernel/services/Catalog/services/transaction/transaction.repository.ts)
records changes to a resource's files. It can stay open while a pod uploads data. Committing it advances
the resource's branch head and assigns a sequence number in PostgreSQL. That number identifies the version
within the branch. A snapshot replaces the file set for the new version. An append adds to it.

**Datasets** owns the tabular interpretation of those files. Applying or changing a [schema](docs/design/datasets.md)
records a view at the current sequence without advancing the head. **Mediasets** uses the same Catalog transactions and associates the files
with [media items](applications/mediasets/microservice/src/services/item), metadata and previews.

## From dataset rows to objects

[Ontology Semantic](applications/ontology-semantic/microservice/src/ontology-semantic.service.ts)
owns the object, link and action definitions. [Ontology Query](docs/design/ontology-query.md) resolves the object
types a caller can read and queries their live generations using current property definitions. It executes
both quick searches and advanced SQL inside a read-only transaction supplied by Ontology Storage.

An [object type](libraries/shared/domain/Ontology/ObjectType.ts) maps properties to a backing dataset and
identifies a primary key and title property. A [link type](libraries/shared/domain/Ontology/LinkType.ts)
can use a foreign key or a join dataset. [Kinetics](applications/ontology-kinetic/microservice/src/ontology-kinetic.service.ts)
executes actions, turning their parameters and effects into edits to individual objects.

Kinetics calls [Ontology Storage](applications/ontology-storage/microservice/src/) directly to
queue the edits, then to apply them to the live generation. Users can change objects without writing into a dataset that
the next sync or transform may replace.

When a backing dataset changes on `main`, [Holocron's listener](applications/holocron/microservice/src/listeners/backing-dataset-updated.processor.ts)
starts indexing the affected object types. Holocron drains queued edits into an edits dataset and requests
a forced build with two targets. A [Python transform](repository-templates/holocron-pipelines/src/holocron_pipelines/merge.py)
merges the backing rows and edits. The [generation runner](applications/holocron/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
loads that result into a new table on a separate PostgreSQL server. When Holocron requests promotion,
Storage applies edits queued during the build before switching the live generation.

## Server and repository boundaries

The [frontend](platform/frontend/src) mounts each application's [routes and components](platform/frontend/src/apps)
in a shared shell. [Feature SDKs](platform/frontend/src/SDKs) handle API calls and state.
[Standard UI](libraries/standard-ui) supplies shared components, icons, dialogs and theme tokens.

[MainServerModule](platform/server/src/main-server.module.ts) loads the packages under
`applications/<app>/microservice` into one process. Applications use each other's exported services.
Controllers validate requests against [shared contracts](libraries/shared/domain), services coordinate
operations, and repositories perform SQL through Kysely.

[KernelModule](platform/kernel/kernel.module.ts) supplies shared services and infrastructure.
[Transaction context](platform/kernel/db/transactional) lets calls across applications use the same
database transaction. Each repository operation applies the caller's role and identity for the query
and restores the previous identity on return. Holocron's index uses a separate connection and transaction.

For durable jobs and events, the server writes to a [PostgreSQL outbox](platform/kernel/infra/durable)
in the same transaction as the change. After commit, a relay delivers the work through BullMQ on Redis.
Live UI updates take a separate path through Redis pub/sub and the [WebSocket gateway](platform/server/src/services/Realtime).

Workspace administrators can open [Architecture](platform/frontend/src/apps/architecture/routes/index.tsx)
at `/architecture` to inspect the running database's tables, columns and relationships.

## Runtime and local development

[Local setup](README.md#run-locally) uses [Docker Compose](docker-compose.yml) for PostgreSQL, Redis,
GoTrue and SeaweedFS. The server applies [workspace migrations](platform/server/migrations) at startup.
Ontology Storage applies its [index migrations](applications/ontology-storage/microservice/migrations) separately.

Use `npm run dev:server` or `npm run dev:frontend` to start either process on its own. The server's
[logger](libraries/shared/server/system.ts) accepts `LOG_LEVEL` values of `debug`, `info` (default),
`warning` and `error`. Set `LOG_TIMESTAMPS=false` to omit timestamps or `LOG_APP_NAME` to change the process name.

| Default address | Purpose |
| --- | --- |
| `localhost:5173` | Vite serves the frontend and proxies `/api`, `/socket` and `/auth-api` |
| `localhost:4000` | NestJS API, including `GET /api/health` for the workspace database |
| `localhost:4103` | IDE proxy for browser sessions |
| `localhost:9999` | GoTrue authentication |
| `localhost:5432` and `localhost:5433` | Workspace and Holocron index PostgreSQL servers |
| `localhost:6379` and `localhost:9000` | Redis and the SeaweedFS S3 endpoint |

[Kubes](applications/kubes/microservice/src/kubes.service.ts) manages two kinds of workloads. IDE sessions
and connector probes use StatefulSets that can scale down when idle and keep their volumes. Each IDE session
belongs to one user and one code workspace. Check runs and Forge attempts use short-lived Kubernetes Jobs.

The [IDE image](images/code-workspace-ide) includes the [Quarry extension](applications/code-workspace/vscode-extension).
The [Python image](images/python-transforms) runs probes and Forge jobs using [Quarry's Python package](libraries/quarry-python).
The server hosts the Git repositories. [Repository templates](repository-templates) supply the initial workspace
files, connector code and Holocron pipelines.

For a remote cluster, make both images available to the nodes at `QUARRY_IMAGE_TAG` (default `dev`).
Set `KUBES_CONTEXT` and `KUBES_NAMESPACE` for the cluster and `KUBES_NODE_HOST` to a node the server can reach.
Pods need routes back to the server, object storage and index database. Configure
`CODE_WORKSPACE_SESSION_SERVER_URL`, `STORAGE_ENDPOINT` and `HOLOCRON_TABULAR_INDEX_JOB_HOST` in
[the environment](.env.example).

### Linked worktrees

In a fresh linked checkout, run `npm run worktree:setup` before copying any configuration or installing
dependencies. [Setup](scripts/worktree.mjs) creates a private Compose project for the two PostgreSQL servers,
Redis and SeaweedFS. It generates `.env` with dedicated ports and a Kubernetes namespace, and shares
the main checkout's GoTrue instance. Keep that instance running. Run `npm install` and `npm run dev` in
the worktree. Use `docker compose down` there before removing it to keep its volumes.

### Library and datasets over MCP

The [agent guide](docs/design/mcp.md) covers data connections, workspace edits, builds, lineage,
ontology authoring, media and administration. Tools sit beside their service's HTTP controllers
and use the same principal and services. Shared contracts live under each domain’s MCP namespace.

Connect a Streamable HTTP client to `$QUARRY_SERVER_URL/api/mcp`. Send the current Quarry session’s
access token as `Authorization: Bearer <access-token>` on every request. Use only a client you trust
with your workspace permissions. Each call checks access. Code Workspace operations use a member-specific
handle from `quarry_workspace_open` that expires after 30 minutes. Other tools accept resource RIDs directly.

Use the [Library tools](platform/server/src/services/Library/controllers/library.tools.ts) to find a dataset.

1. Call `quarry_library_list_projects` with `{}` to list visible projects.
2. Pass a project RID as `rid` to `quarry_library_tree` with `"type":"dataset"` to find datasets.
   For immediate children, pass a project or folder RID to `quarry_library_list_children`.
3. If you have a path, `quarry_library_resolve` returns the RID. To inspect a project or folder,
   call `quarry_library_get` with its path or RID in `reference`.

Use the [Dataset tools](applications/datasets/microservice/src/controllers/dataset.tools.ts) directly
with a dataset RID. To inspect the schema, use `quarry_dataset_get` with a path or RID in `reference`.
The response includes the selected sequence, latest sequence, schema and file count. The tool returns
`rowCount: 0` for a version without files and `null` otherwise.

| Tool | What to pass with the dataset RID |
| --- | --- |
| `quarry_dataset_list_versions` | Use `nextOffset` as `offset` to page through committed versions and schema changes. |
| `quarry_dataset_preview` | Optionally select `columns` by name in the desired order. |
| `quarry_dataset_get_column_stats` | No other input required. This scans the table for row count, nulls and approximate distinct values. |
| `quarry_dataset_list_files` | Use `nextOffset` as `offset` to page through logical paths, formats and sizes. |
| `quarry_dataset_preview_file` | Pass a listed `path`. CSV and Parquet return rows. JSON returns up to 8,000 characters and a `truncated` flag. |

Both row previews default to 10 rows and accept a `limit` from 1 to 100. To compare versions, use the
same RID and pass a different `sequence` on each read. Omit `sequence` for the latest version.
