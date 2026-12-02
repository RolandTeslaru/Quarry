# Adding a connector

_Written 2026-11-30, for whoever adds the next source type (person or agent). The design behind it:
[data-connection.md](data-connection.md); where probes run: [kubes.md](kubes.md). The reference connector
is PostgreSQL, and the only relational one: copy it. There's no shared kit to build on: each connector is its own
template._

A **connector** is one source type (PostgreSQL, MySQL, S3, …). It's made of two things:

1. **A definition, in TypeScript** (`libraries/integrations/<System>/`): what the forms ask for (the credential's
   fields, the source's settings, what a sync copies) and how the server validates it. It never opens a connection.
2. **A repository template, in Python** (`repository-templates/<definition id>/`): the code that reads the system.
   Creating a source creates a hidden code workspace from it, owned by Data Connection's account; each sync adds one
   file to that workspace; running a sync is a Forge build of that file's transform, as the user who starts it. Its
   probes (Test, Explore, Preview) run from the template itself, in one environ per connector type (§5).

Nobody edits a source's workspace: everything a connector does lives in the template, and every source of that type
gets the same code.

---

## 1. Worked example: MySQL

Adding MySQL touches these files and nothing else:

```
libraries/integrations/MySQL/credential.ts           the login: host, port, database, user, password, ssl
libraries/integrations/MySQL/source-definition.ts    id 'mysql', settings, sync config (table | query)
libraries/integrations/definitions.ts                one line in SOURCE_DEFINITIONS

repository-templates/mysql/                          copied from repository-templates/postgres/
  template.yml                                       id: mysql, displayName, description
  pyproject.toml                                     name mysql-connector, the driver
  uv.lock                                            `uv lock`
  quarry-ci.yml                                      unchanged
  README.md                                          one paragraph
  src/connector/__init__.py                          unchanged
  src/connector/source.py                            unchanged
  src/connector/pipeline.py                          unchanged
  src/connector/mysql.py                             the logic: read, check_connection, list_tables, read_sample
  src/connector/probe.py                             imports from connector.mysql
  src/connector/syncs/__init__.py                    unchanged
  src/connector/syncs/$$SYNC_SAFE_RID$$.py           imports read from connector.mysql
  tests/test_pipeline.py                             unchanged
  tests/test_probe.py                                unchanged
  tests/test_mysql.py                                the pure helpers: query building, quoting, the URI, types
```

The template's folder name **is** the definition's id: `DataConnection.getCodeWorkspaceTemplateDirectory('mysql')`
is `repository-templates/mysql`. Everything else is found by convention: the package is always `connector`, the
probes are always in `src/connector/probe.py`, the syncs always in `src/connector/syncs/`.

---

## 2. The definition (TypeScript)

Copy `libraries/integrations/Postgres/credential.ts` and `source-definition.ts`. Don't write a `runtime.ts`: that's
the TypeScript runtime the templates replace (`runtimes.ts`, the Data Connection runtime image), kept only until
it's removed.

**The credential** (`defineCredential`): everything needed to log in, so one credential can back several sources.
Its `Fields` keys are exactly the keys the Python code reads (`source.credential["host"]`). Mark secrets with
`.meta({ secret: true })`: forms mask them.

**The source definition** (`defineSource`):

| Field | What it is |
| --- | --- |
| `id` | kebab-case, also the template folder's name and the credential's `id` by convention |
| `displayName`, `description`, `icon` | what the type picker shows (`icon` isn't rendered yet) |
| `capabilities` | `{ explore: true }` if it has tables to list (a database; not a single API endpoint) |
| `credential` | its credential template, or `null` if it logs in with nothing |
| `Config` | the source's own settings, beyond the login (Postgres has none: `z.object({})`). Python reads them as `source.config` |
| `sync.Config` | what one sync copies. A database: `z.discriminatedUnion('kind', [table, query])`. Python gets it parsed, defaults applied, as `CONFIG` |

Annotate every field with `.meta({ title, description })`: the forms are rendered from the JSON Schema of these zod
objects (`toWire`), so there's no frontend code per connector.

Register it in `SOURCE_DEFINITIONS` (`definitions.ts`). The server validates a new source's config and a new sync's
config against these schemas before anything reaches the template.

---

## 3. The template (Python)

### template.yml

```yaml
id: mysql
version: 1
displayName: MySQL connector
description: A MySQL source's syncs, generated and kept by Data Connection.

instance:
  - src/connector/syncs/$$SYNC_SAFE_RID$$.py

params:
  workspace:
    - SOURCE_RID
  instance:
    - SYNC_SAFE_RID
    - SYNC_RID
    - OUTPUT_RID
    - SYNC_CONFIG
```

The params are fixed: `ConnectorService` gives exactly these values, and rendering fails if the list doesn't match
them, or if a file uses a `$$NAME$$` that has no value. `$$NAME$$` is replaced as text, everywhere in a file and in paths.

| Param | Value | Used in |
| --- | --- | --- |
| `SOURCE_RID` | the source's RID | `source.py`, once, when the source is created |
| `SYNC_SAFE_RID` | the sync's RID with `.` and `-` as `_` (a valid module name) | the sync file's name |
| `SYNC_RID` | the sync's RID | the sync file's header comment |
| `OUTPUT_RID` | the dataset the sync writes | `Output("$$OUTPUT_RID$$")` |
| `SYNC_CONFIG` | the sync's config as JSON | `json.loads(r"""$$SYNC_CONFIG$$""")` |

Bump `version` whenever a workspace file changes. What picks a change up:

- **Probes, at once:** the probe environ is rebuilt on the next probe whenever the template's files change (its spec's
  hash), version bump or not; a bump also gives it a new environ (`mysql:2`).
- **Syncs of new sources:** their workspace is created from the template as it is.
- **Syncs of existing sources: not yet.** Their workspaces keep the files they were created with (open in
  [data-connection.md](data-connection.md) §11).

### The files

- **`src/connector/source.py`**: `SOURCE_RID = "$$SOURCE_RID$$"`. Unchanged across connectors.
- **`src/connector/pipeline.py`**: discovers the transforms in `syncs`. Unchanged.
- **`src/connector/syncs/$$SYNC_SAFE_RID$$.py`**: one sync, a transform with a fixed function name `sync`, reading
  through the connector's module:

  ```python
  @transform.using(source=Source(SOURCE_RID), out=Output("$$OUTPUT_RID$$"))
  def sync(source: RevealedSource, out: TransformOutput):
      out.write_table(read(source, CONFIG))
  ```

  Keep it this thin: it's rendered once per sync and never re-rendered, so logic here can't be fixed later. Logic
  goes in the connector's module.
- **`src/connector/<system>.py`**: all of the connector's logic. See §4.
- **`src/connector/probe.py`**: the three probes. See §5.
- **`quarry-ci.yml`**: `uv sync --frozen`, `pytest -q`, then `quarry/publish-transforms`. Unchanged: every commit
  Data Connection makes runs it, and a failing test stops the syncs from publishing.

### Dependencies

Add the driver to `pyproject.toml` and run `uv lock` in the template folder. Checks and builds install from the lock
(`uv sync --frozen --no-dev`), each connector with its own packages. `quarry.transforms`, `quarry.data_connection`
and `quarry.foundations` come with the runtime image: don't list them. Prefer a driver that returns Arrow:

| Kind | Driver |
| --- | --- |
| PostgreSQL, Snowflake, BigQuery, SQLite | ADBC (`adbc-driver-*`), as `postgres.py` |
| MySQL, SQL Server, Oracle | check ADBC's driver first; ConnectorX also returns Arrow |
| Files in S3, GCS, Azure | PyArrow's or Polars's readers (`pyarrow.fs`, `pl.scan_*`) |

---

## 4. The connector's module

`postgres.py` is the reference. A relational connector exposes four functions:

```python
def read(source: RevealedSource, config: dict) -> pa.RecordBatchReader      # a sync: the whole result, streamed
def check_connection(source: RevealedSource) -> None                         # Test: raises if it can't connect
def list_tables(source: RevealedSource) -> list[dict[str, str]]              # Explore: [{ "schema", "name" }]
def read_sample(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table   # Preview
```

Rules every connector keeps:

- **Read-only.** Open the connection read-only if the system can (`default_transaction_read_only=on` for Postgres),
  whatever role the credential has.
- **Stream.** `read` returns a `pa.RecordBatchReader`: one batch in memory at a time. Sources can be far bigger than
  the job's memory (1 CPU and 4 GB by default). Hold the cursor and connection open in the generator and close them in
  `finally` (`get_batches`).
- **Plain types only.** What's written must map onto Quarry's column types (`Catalog.ColumnSchema.Type`: string,
  integer, long, double, boolean, date, timestamp, binary, decimal(p,s)). Convert anything else in the module:
  extension types, uuids to text, json to text, decimals wider than 38 digits to text. Lists and structs have no
  Quarry type yet: convert them to JSON text.
- **An empty result keeps its schema.** The schema comes from the query, not from the first batch.
- **Quote identifiers, bind values.** Table and schema names through `quote_identifier`, values (a limit) as query
  parameters, never formatted into SQL.
- **Explore leaves out the system's own catalogs** (`pg_catalog`, `information_schema`, `mysql`, `sys`, …).
- **Errors are the message the user sees.** Let the driver's error through (it says "password authentication
  failed"); never put a credential value in a message or a log.

---

## 5. Probes

A probe is a function Data Connection runs while a user waits on the source's page. They're in
`src/connector/probe.py`, marked with `quarry.data_connection`'s `@probe`, and named by their function. A probe is the
connector type's, not a source's: it declares no source, and gets the one it's asked about, revealed, as its first
argument. Don't import `SOURCE_RID` here: in the probe environ it's still the placeholder.

```python
from quarry.data_connection import RevealedSource, probe

from connector.mysql import check_connection, list_tables, read_sample


@probe
def test(source: RevealedSource) -> None:
    check_connection(source)


@probe
def explore(source: RevealedSource) -> list[dict[str, str]]:
    return list_tables(source)


@probe
def preview(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    return read_sample(source, schema, table, limit)
```

| Probe | Returns | The page shows |
| --- | --- | --- |
| `test` | nothing; raises on failure | "Connected", or the error's message |
| `explore` | `[{ "schema", "name" }]` (`DataConnection.Source.Table`) | the table tree |
| `preview` | a `pa.Table` (the runner turns it into columns with Quarry's types, and rows) | the first rows |

A connector without tables (an API) has `test` only, and `capabilities: {}`.

### How one runs

A click on Explore, for a MySQL source:

1. **`ProbeService`** (Data Connection) checks the user's `read` on the source (gated and audited), and reveals its
   credential as Data Connection's account, as a sync job's is.
2. **The probe environ:** `kubes.environ.ensure(DATA_CONNECTION, 'mysql:1', spec)`, a Kubes environ keyed by the
   template's id and version. The first probe of the type materializes it: the runtime image, the template's workspace
   files in `/work/connector`, `uv venv` and `uv sync --frozen` (the venv in `/work/connector/.venv`, on the environ's
   volume), as `transform`. Every later probe, for any MySQL source, reuses it; it sleeps after ten idle minutes and
   wakes in about two seconds. Its spec is `DataConnection.Probe.getEnvironSpec` (requests 0.1 CPU and 0.25 GB, limits
   2 CPUs and 1 GB): change it there.
3. **One process per probe:** `python -m quarry.data_connection.run explore` in the environ, with
   `{"source": {"rid", "config", "credential": {"rid", "values"}}, "arguments": {…}}` on stdin. The credential reaches
   that process only, on stdin, never in a file, an argument or the environment; it opens its own connection and
   closes it.
4. **The answer** is one JSON object on stdout: `{"result": …}`, or `{"error": {"message"}}` when the probe raised.
   A raised probe is the source's answer (424, or `ok: false` for Test), not Quarry failing. A probe's prints go to
   stderr. A returned `pa.Table` comes back as columns with Quarry's types, and rows.

What it costs (Postgres, measured): materializing about 1 s (14 s if nothing is in the uv cache yet), the first probe
after it about 4 s, then about 1.4 s a probe, almost all of it Python importing the driver.

---

## 6. Testing it

**Unit tests, no system needed** (`tests/test_<system>.py`): query building, identifier quoting, the connection URI's
escaping and options, type conversion. `tests/test_pipeline.py` and `tests/test_probe.py` are the same for every
connector. These run in every source workspace's check, so they must pass without a network.

**Against a real system**, copy the template into a scratch folder, as the probe environ gets it (the workspace
files, not the sync file), and run the tests and probes there:

```sh
mkdir -p /tmp/connector && rsync -a --exclude .venv --exclude __pycache__ \
    --exclude 'syncs/$$SYNC_SAFE_RID$$.py' repository-templates/mysql/ /tmp/connector/

cd /tmp/connector
TP=~/Desktop/Quarry/applications/code-workspace/transforms-python
uv run --project $TP --group dev --with <the driver> python -m pytest -q tests
echo '<request>' | uv run --project $TP --with <the driver> python -m quarry.data_connection.run explore
```

The request is `{"source": {"rid", "config", "credential": {"rid", "values"}}, "arguments": {…}}`, as §5 describes.
Build it from an environment variable in a script, so the password is never typed or printed. Delete the scratch
folder afterwards. Never run a template's environment inside `repository-templates/` (it would leave a `.venv`
there; loading skips `.venv` and `__pycache__`, but it's noise).

**In the app**, after restarting the server (definitions are code, loaded once):

1. Keychain: create a credential of the new template.
2. Data Connection: create a source with it. This creates the hidden workspace and runs its first check.
3. Test and Explore on its page. The first probe materializes the type's environ (Kubernetes must be on: Docker
   Desktop → Settings → Kubernetes).
4. Add a sync, wait for its commit's check to publish, run it, and open the dataset.

---

## 7. What templates can't do yet

- **Append syncs.** `sync.Config` may offer an incremental column, but no template reads by it or keeps state yet
  ([data-connection.md](data-connection.md) §7). Offer snapshots only until it's built.
- **Template updates for existing sources' syncs** (§3, `version`). Probes pick changes up on their own.
- **"Computed by"** shows the source's hidden workspace on a sync's dataset ([data-connection.md](data-connection.md)
  §11).
