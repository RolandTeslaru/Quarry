# Data Connection — Sources and Syncs

_Design, 2026-11-29: connectors as Python templates, replacing the TypeScript and DuckDB runtimes. Built 2026-11-30 to
12-02 with a hidden code workspace per source; **since 2026-12-04 a source has no workspace**: a sync's job renders its
template straight into its pod, and Data Connection publishes its recipe itself (§10). Datasets:
[catalog.md](catalog.md). Builds and recipes: [forge.md](forge.md). Jobs and their runners:
[forge-runtimes.md](forge-runtimes.md). Schedules: [schedules.md](schedules.md). Credentials: [keychain.md](keychain.md)._

Data Connection gets raw data from external systems into datasets. It's the **first layer** of the platform:
transforms, ontology mapping and indexing only consume the datasets it writes.

**A connector is Python**, a repository template under `repository-templates/data-connectors/<system>/`. A sync is one
transform rendered from it, and a run is an ordinary Forge build: its job's pod gets the template's files with the
sync's file rendered in, and runs that transform. Test connection and table browsing are functions in the same
template, run in the system's probe environ. Adding a system is adding a template folder.

---

## 1. Example

Ana connects **Fleet DB**, a Postgres database, and syncs its `public.tools` table into `/Fleet/raw/tools`.

1. **She creates the source.** In the Data Connection app she fills in the form: host `fleet-db.internal`, port
   `5432`, database `fleet`, and her credential **Fleet DB login**. Clicking Create saves the source, and grants Data
   Connection's account what it needs on it (§8). Nothing else is made.
2. **She tests it.** The source page's **Test connection** runs the template's `test()` in Postgres's probe environ: a
   Kubes environ with the template's files and their environment, shared by every Postgres source. It connects and
   disconnects: "Connected". **Explore** runs `explore()` the same way and lists the tables.
3. **She creates a sync** of `public.tools` into `/Fleet/raw/tools`, every 6 hours. Data Connection creates the empty
   dataset, publishes the source's recipes again (one per sync, Fleet DB as their producer and input), and creates the
   Forge schedule (§9). The sync can run at once.
4. **It runs.** At 06:00 the schedule starts a build of `tools`, **as Ana**, so the dataset says "Updated by Ana", as
   in Foundry. Its one job is a `data-connection` job: Data Connection's runner writes the template's files into the
   job's pod, the sync's file rendered in, and runs `uv sync`; it reveals Fleet DB for the job, and streams the sync's
   transform, which reads `public.tools` and writes the dataset.

Ana never has a grant on Fleet DB login, the credential: **the source is her permission**, and its credential is
reached through it (§8).

The job pod's `/work/code` for that run:

```
src/connector/postgres.py                    the connector: connect, read a table or a query, explore
src/connector/probe.py                       test, explore, preview
src/connector/pipeline.py                    finds the syncs' transforms
src/connector/source.py                      SOURCE_RID = "ri.data-connection.main.source.…"    (rendered per source)
src/connector/syncs/ri_data_connection_….py  the sync's transform                                (rendered per sync)
pyproject.toml, uv.lock, tests/
```

The sync's file, rendered (its module is named after the sync's RID, `DataConnection.Sync.getSafeRid`):

```python
import json

from quarry.data_connection import RevealedSource, Source
from quarry.transforms import Output, TransformOutput, transform

from connector.postgres import read
from connector.source import SOURCE_RID

CONFIG = json.loads(r"""{"kind": "table", "schema": "public", "table": "tools"}""")


@transform.using(
    source=Source(SOURCE_RID),
    out=Output("ri.catalog.main.dataset.…"),
)
def sync(source: RevealedSource, out: TransformOutput):
    out.write_table(read(source, CONFIG))
```

The function gets the source **revealed**: `source.config` (host, port, database) and `source.credential` (its
values, as `source.credential["password"]`). The source's config isn't in the code, so editing it commits nothing.

---

## 2. Model

| Thing | RID | Library resource? | What it is |
| --- | --- | --- | --- |
| **Source** | `ri.data-connection.main.source.…` | **yes**: in a folder, grants, trash | How to reach one external system |
| **Sync** | `ri.data-connection.main.sync.…` | no: its source's | What to copy, into which dataset |
| Output dataset | `ri.catalog.main.dataset.…` | yes (Catalog's) | The raw dataset a sync writes, written by its sync only |

A **run** is a Forge build of the sync's dataset. Its history, logs and retries are Forge's; Data Connection stores
nothing per run.

```ts
Source {
    rid, name, description, parentRid, …,          // Resource.Base
    definitionId:    "postgres",                    // which system: its template, repository-templates/postgres
    config:          { host, port, database },      // the definition's Config, given to its code revealed
    credentialRid:   Credential.Rid | null,         // null iff the definition takes none
    outputFolderRid: Resource.Rid | null,           // where its syncs' datasets go by default
}

Sync {
    rid, sourceRid, name,
    config:           { kind: "table", schema: "public", table: "tools" },   // the definition's sync Config
    outputDatasetRid,
    createdBy, createdAt,
}
```

`Sync.schedule` and `enabled` go: a sync's schedules are Forge's (§9).

### The raw-layer rule

A raw dataset is a **faithful copy**: same columns, same names, no cleaning. Interpretation happens downstream, so a bad
cleaning rule is fixed by rebuilding, never by pulling from the source again.

---

## 3. Connector templates

One folder per system, a repository template (`RepositoryTemplate`, `libraries/shared/server/repository-template.ts`):
real files with `$$NAME$$` placeholders, and a `template.yml` that says which files are rendered once per
**instance**. The template's own files are rendered once per source; each sync is an instance.

```yaml
# repository-templates/data-connectors/postgres/template.yml
id: postgres
version: 1
displayName: PostgreSQL connector

instance:
  - src/connector/syncs/$$SYNC_SAFE_RID$$.py

params:
  workspace: [SOURCE_RID]
  instance:  [SYNC_SAFE_RID, SYNC_RID, OUTPUT_RID, SYNC_CONFIG]      # SYNC_CONFIG: the sync's config, as JSON
```

The connector code is Quarry's, not the user's, and nobody edits it per source. A job renders the template as it is in
Quarry's repository when it runs, and the probe environ of a new `version` is made fresh. A sync's recipe records the
version it was published with (`templateVersion`).

**The source definitions stay** (`libraries/integrations/*/definition.ts` and `credential.ts`): the forms are rendered
from them (the Config, the sync Config and the credential template, as JSON Schema), and the server validates
against them. Their `runtime.ts`, `core/runtime.ts`, `core/duckdb.ts` and `runtimes.ts` go.

The libraries a connector uses are the template's choice, in its `pyproject.toml`: psycopg and Polars for Postgres,
dlt for REST and SaaS sources (Apache 2.0). Airbyte's connectors aren't used: most are ELv2.

---

## 4. Creating a source

`POST /sources`:

1. Validate the config against the definition, check `read` on the credential, assert `write` on the parent folder.
2. Save the source.
3. Grant Data Connection's account `editor` on the source and `viewer` on its credential: it reads the credential,
   still encrypted, for the source's probes and jobs (§8).

The source is **created first, probed after**: Test connection and Explore are on the source page. Editing a source's
config or credential changes the source only: its code reads them when it runs.

---

## 5. Syncs

**Creating one** (`POST /sources/:rid/syncs`):

1. Validate the config against the definition's sync Config, and create the empty output dataset (`write` on its
   folder).
2. Save the sync, then publish the source's recipes again (`PublisherService`): Forge replaces a producer's recipes as
   a set, so it's always all of the source's enabled syncs. Each recipe:
   - `runtimeConfig`: `{ type: 'data-connection', sourceRid, syncRid, syncConfig, templateVersion }`;
   - its producer and only input is the source, at `write` (`forge.recipe_input` kind `source`): the dataset's
     lineage, and its "Computed by", name the source;
   - its output is the sync's dataset, written whole (a `snapshot`);
   - its compute is fixed, 1 CPU and 2 GB: a copy mostly waits on the source and storage.

The sync can run as soon as it's saved. Editing and deleting syncs aren't built yet; both will publish the set again.

**Running one** is building its dataset: `POST /sources/:rid/syncs/:syncRid/run` starts a Forge build of the output
dataset as the caller, forced (a sync reads no dataset, so Forge never sees it as out of date). Forge checks the
caller has `write` on the dataset and on the source, the recipe's input, and mints the job's token: the caller's,
scoped to those. Data Connection's runner (`services/forge-job-runner/`) then runs the job:

1. **Its pod** (`@ForgeJobSpec('data-connection')`): the template's files with the sync's file rendered in, under
   `/work/code`, and `uv venv` plus `uv sync --frozen` as its setup, all before the runner gets it.
2. **The source, revealed** (`DataConnectionService.getJobConnection`): for a job's own token only — a user's token
   is refused, so having a source never shows anyone its credential's values — and only for a source its scope has
   `write` on, which it has only if its recipe reads the source. The credential is read as Data Connection's account
   and decrypted in the server.
3. **The run:** the sync's transform (`connector.syncs.<safe rid>.sync`) streamed with its handoff — no inputs, its
   dataset as `out`, the revealed source as `source` — and served by `StdioApp` with `DatasetsOutputMiddleware`, which
   commits the dataset if it exits 0 ([forge-runtimes.md](forge-runtimes.md)).

The Python never gets the token: it gets the source's config and its credential's values, for this one run.

---

## 6. Probes

A probe asks the source something while a user waits: test the connection, list its tables, preview one. Probes are
functions in the template's `probe.py`, declared like transforms but with
`quarry.data_connection`'s `@probe`, and given the source revealed, as a sync is:

```python
from quarry.data_connection import Source, probe

from connector.postgres import connect, list_tables, read_sample
from connector.source import SOURCE_RID


@probe.using(source=Source(SOURCE_RID))
def test(source):
    connect(source).close()                    # raising fails the test, with its message


@probe.using(source=Source(SOURCE_RID))
def explore(source) -> list[dict]:
    return list_tables(source)                 # [{ schema, table, columns }]


@probe.using(source=Source(SOURCE_RID))
def preview(source, schema: str, table: str, limit: int):
    return read_sample(source, schema, table, limit)
```

**Running one:**

1. Data Connection checks the caller has `read` on the source, then reveals the source as its own account. A probe
   has no job token, so Data Connection reveals it directly, as `SourceProbes` decrypts it today.
2. It runs probe `explore` in the type's probe environ: a Kubes environ from the Python transforms image, with the
   connector template's files and their environment, one per template version ([connectors.md](connectors.md),
   [kubes.md](kubes.md)).
3. The probe is one exec in it: `python -m quarry.data_connection.run explore`, with the arguments and the revealed
   source on stdin.
4. The function's return value comes back as JSON on stdout: Data Connection returns it. A raised error is the answer
   for `test` ("Connected" or the message), and a 424 for the others.

A probe is one process in a kept environ: about two seconds when it's asleep, less when it's awake. Airbyte runs `check` and `discover` in one container each.

---

## 7. Snapshot, append and state

Every sync is a **snapshot** for now (decided 2026-12-04): each run replaces the dataset's view with the copy it made.

**Incremental syncs**, later: an `append` recipe output with its incremental column, the previous run's state (what
it read up to, such as the column's highest value) passed in the handoff, and the run's new state reported back and
committed with the output (Catalog already keeps incremental state on transactions). **Streaming syncs** — a process
that never stops, reading Kafka or a database's change log into a streaming dataset — are a separate design.

---

## 8. Permissions

**Data Connection's account** is an internal user, like Holocron's (`Identity.InternalUser`). It reads sources'
credentials, still encrypted, for their probes and jobs. **It never runs a build**: syncs run as the person who
started them, or the schedule's owner, so a dataset's "Updated by" is a person.

Who acts as whom, for Ana's Fleet DB and its `tools` sync:

```mermaid
sequenceDiagram
    actor Ana
    participant DC as Data Connection
    participant Forge
    participant Pod as Job pod
    participant KC as Keychain

    Note over Ana,KC: Setting up, as Ana
    Ana->>DC: create source Fleet DB, then sync tools
    DC->>DC: checks Ana: write on folder, read on credential, write on source
    DC->>KC: grant the account viewer on the credential
    DC->>Forge: publish the source's recipes (producer and input: Fleet DB)

    Note over Ana,KC: Running, as Ana
    Ana->>Forge: build tools (Run, or her schedule at 06:00)
    Forge->>Forge: checks Ana: write on tools, write on Fleet DB
    Forge->>DC: the job, Ana's token scoped to the recipe
    DC->>Pod: the template's files, uv sync
    DC->>DC: a job token? its scope has write on Fleet DB?
    DC->>KC: the credential, as the account
    KC-->>DC: still encrypted, decrypted here
    DC->>Pod: the sync's transform, Fleet DB revealed on its stdin
    Pod->>Pod: reads public.tools (no token)
    Pod-->>DC: tools' files, through signed URLs
    DC->>Forge: committed with Ana's token
    Note over Forge: tools: Updated by Ana
```

**The source is the permission.** As in Foundry, nobody using a source needs a grant on its credential: they need a
level on the source, and its credential is revealed through it, to Quarry's code only.

| Who | Needs | Why |
| --- | --- | --- |
| Creating a source | `write` on the folder, `read` on the credential | `read` lets Quarry's own code use a credential, as for any source |
| Data Connection's account | `editor` on each source, `viewer` on its credential | it reads the credential, encrypted, for probes and jobs. Granted when the source is created, while the user saving it has access |
| Running a sync, or a schedule's owner | `write` on the source and the output dataset | Forge checks the outputs, and every input at its action |
| Probing | `read` on the source | Data Connection reveals the source for the probe |

**`KeychainCredential` stays for user transforms** (`quarry.foundations`): a transform a user writes in their own
workspace names a credential directly, and needs `write` on it, since their code sees the values.

---

## 9. Schedules

A sync is scheduled with a Forge schedule ([schedules.md](schedules.md)) on its dataset: Forge owns the schedule and
its timer, Data Connection's dialog and panel create and edit it.

- **The sync first, then its schedule.** Creating a sync creates its output dataset at once, empty, so the schedule has
  a dataset to target before the sync has ever run.
- **The sync dialog's Schedule step is Forge's Trigger step**, with a third choice, "Only when I run it". Its fields
  move out of `ForgeSDK/dialogs/schedule-dialogs.tsx` into a component in `ForgeSDK/ui/`, which both wizards render.
  The rest of Forge's wizard doesn't apply: the sync decides the target, and its output the location.
- **On Create** the dialog creates the sync, then, unless "Only when I run it" was chosen, a Forge schedule with that
  trigger: target `manual` on the sync's `outputDatasetRid`, `forceBuild: true`, named after the sync, in its output's
  folder. Two saves: a failure between them leaves the sync without a schedule, which its panel can add.
- **The sync panel** lists the schedules on its dataset (`Forge.API.Schedule.list({ resourceRid })`), and adds,
  edits, pauses, resumes and runs them through Forge's API. An edit there shows the Trigger step only. Its run history
  is that dataset's builds.
- **The schedule knows the dataset, not the sync.** That holds while a sync keeps its dataset. An edit that points a
  sync at another dataset will have to move its schedules' targets with it.

---

## 10. What changes

| Before | Now |
| --- | --- |
| `libraries/integrations/*/runtime.ts`, `core/runtime.ts`, `core/duckdb.ts`, `runtimes.ts`, the data-connection runtime image | `repository-templates/data-connectors/<system>/`, in Python, run in the Python transforms image |
| `SourceProbes`: DuckDB in the server process | Probes in the type's Kubes environ, the source revealed by Data Connection (2026-12-02) |
| A hidden code workspace per source, a commit per sync, its check publishing the recipe (2026-11-30 to 12-03) | No workspace: Data Connection publishes the recipes, and the job renders the template (2026-12-04) |
| A sync's recipe read its credential | It reads its source: `forge.recipe_input` kind `source`, and the source is its producer |
| `Sync.schedule`, `enabled` | Forge schedules on the dataset |
| The state an append run kept in the source runtime | Snapshots only, for now (§7) |

---

## 11. Open questions

- **A sync's template version** is recorded on its recipe but not checked: a job renders the template as it is now.
  A new version should publish every source's recipes again, or the job should refuse a version it can't render.
- **Sources from before the account's grants** (the TypeScript era) can't be read by Data Connection's account, so
  their syncs can't be published: grant them, or recreate them.
- **How `transform.using` takes a `Source`** without `quarry.transforms` importing `quarry.data_connection`: one
  declaration type in `quarry.foundations` (a resource input, with its kind and action) that `KeychainCredential`
  and `Source` both are, so the manifest lists them alike.
- **Deletes in append mode:** a soft-delete column in the source, periodic snapshot reconciliation, or CDC (Postgres
  logical replication).
- **Schema drift:** fail the run, evolve, or record and warn. Leaning: additive changes evolve, type changes fail.
- **What `discover` reveals:** someone who can only see that a source exists also sees its host, database and the
  syncs' configs. Should those need `read`?
- **Large initial loads:** chunked by key range into one transaction, or several appends.
- **Explore lists Postgres's system catalogs** (`pg_catalog`, `information_schema`): the connector's `list_tables`
  should leave them out.
