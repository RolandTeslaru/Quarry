# Quarry

Quarry is a self-hosted data platform that brings data integration, Python pipelines and an ontology
into one workspace. Connect databases and file stores, transform their contents into versioned datasets,
and define the objects and relationships those datasets describe.

Quarry keeps track of how each dataset was built. When a result changes, you can open a previous
version, trace its inputs and see which downstream datasets need rebuilding. You can also edit objects
through actions. Quarry preserves those edits when the underlying data refreshes.

## What you can do

### Bring data into a project

**Library Explorer** organizes sources, datasets, code and other resources into projects and folders.
Access is based on roles assigned to people and groups. Resources inherit grants from their parent
folders and projects.

Upload CSV, JSON or Parquet files directly, or use **Data Connection** to browse a source and sync tables,
query results, collections or files. **Keychain** stores the credentials used to connect.

| Source | Connectors |
| --- | --- |
| SQL databases | PostgreSQL, MySQL, SQL Server, ClickHouse |
| Document databases | MongoDB |
| Object storage | Amazon S3 and S3-compatible stores, Azure Blob Storage, Google Cloud Storage |

### Build and maintain pipelines

In **Code Workspaces**, write Python transforms in a Git repository using VS Code in the browser.
Read inputs with Polars, Arrow or DuckDB and preview your changes on a sample before committing.
Pushing a commit runs checks. Once they pass, the transforms are available for builds.

**Forge** coordinates builds across applications, from source syncs and Python transforms to ontology
indexing. Choose which datasets to build, include upstream dependencies when needed, and follow each
job's progress. Schedule builds by time or trigger them when datasets change.

**Lineage Explorer** shows how resources depend on one another. Follow a dataset upstream to its sources
or downstream to see what a change will affect. Highlight datasets whose inputs or logic have changed,
then save the graph for later.

### Inspect versions and model objects

**Dataset Viewer** lets you preview rows, inspect column statistics, apply a schema to raw files and
revisit earlier versions. **Mediaset Viewer** gives you a searchable gallery of versioned files, with
previews for images, PDFs, audio and video.

In **Ontology Studio**, define what a row represents. Map columns to properties, choose the key that
identifies each object, and connect object types through foreign keys or a join dataset. Define actions
that create, modify or delete objects while preserving the original dataset.

## Run locally

For the web app and file uploads, use a recent Node.js 22 release with npm, Docker with Compose, and OpenSSL.
You can try dataset versioning without a Kubernetes cluster.

From the repository root, create your local configuration once.

```sh
cp .env.example .env
openssl rand -hex 32
```

Set `QUARRY_BOOTSTRAP_ADMIN_EMAIL` in `.env` to the address you'll sign up with. Set
`QUARRY_ENCRYPTION_KEY` to the generated value and keep it safe. Keychain needs the same key to read
stored credentials.

If you have a kubeconfig, check its current context or set `KUBES_CONTEXT` before starting Quarry.
The server tries to create its namespace in the selected cluster at startup.

```sh
npm install
npm run infra
docker compose ps
```

Once both PostgreSQL services are healthy, start the API and frontend.

```sh
npm run dev
```

Open [localhost:5173](http://localhost:5173) and choose **Create an account**. The first verified login
with the configured email becomes the workspace administrator.

**Try it with a CSV.** In Library Explorer, create a project, open it and choose **New → Dataset**.
Upload a CSV with column headers. Change a value locally and use **File → Upload file… → Snapshot**
to upload the revised file. Open **History → Show history** and select the first version to see the
original value.

### Enable connectors, builds and Code Workspaces

Source connections, Python execution and ontology indexing run on Kubernetes.

Stop the development server, enable Kubernetes in Docker Desktop with **Kubeadm** and set
`KUBES_CONTEXT=docker-desktop` in `.env`. Code Workspaces also requires Git and `uv` on the server's
`PATH`. Build the images and restart the development server.

```sh
npm run build:python-transforms
npm run build:code-workspace-ide
npm run dev
```

On subsequent starts, `npm run dev:all` brings up the infrastructure and starts the server and frontend.
Use `docker compose stop` to stop the infrastructure without removing its data.

## Architecture

[How Quarry works](ARCHITECTURE.md) follows a dataset from its source through a build and into the
ontology. It also covers the repository layout, storage, permissions and Kubernetes configuration.
See [Library and datasets over MCP](ARCHITECTURE.md#library-and-datasets-over-mcp) for agent access.
The [documentation index](docs/README.md) links to the guides for each application and shared service.
