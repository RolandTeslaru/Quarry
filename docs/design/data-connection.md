# Data Connection — Sources and Syncs

_Design, 2026-11-29: connectors as code workspace templates. Not built. It replaces the TypeScript and DuckDB
runtimes (`libraries/integrations/*/runtime.ts`, the data-connection runtime image); what's built today is in §10, and
the previous draft is in git history. Datasets: [catalog.md](catalog.md). Builds and recipes: [forge.md](forge.md).
Schedules: [schedules.md](schedules.md). Credentials: [keychain.md](keychain.md). Workspaces and their templates:
[transforms.md](transforms.md)._

Data Connection gets raw data from external systems into datasets. It's the **first layer** of the platform:
transforms, ontology mapping and indexing only consume the datasets it writes.

**A connector is Python**, in a code workspace template under `repository-templates/<system>/`, like Holocron's
`holocron-pipelines`. Every source has a workspace of its own, made from its system's template and hidden from users.
A sync is one transform in it, and a run is an ordinary Forge build. Test connection and table browsing are functions in
the same workspace. Adding a system is adding a template folder.

---

## 1. Example

Ana connects **Fleet DB**, a Postgres database, and syncs its `public.tools` table into `/Fleet/raw/tools`.

1. **She creates the source.** In the Data Connection app she fills in the form: host `fleet-db.internal`, port
   `5432`, database `fleet`, and her credential **Fleet DB login**. Clicking Create saves the source, and Data
   Connection creates its workspace from `repository-templates/postgres/` as its own account, in its own project. The
   first commit holds the connector code and the source's RID.
2. **She tests it.** The source page's **Test connection** runs the workspace's `test()` in a container. It connects
   and disconnects: "Connected". **Explore** runs `explore()` the same way and lists the tables.
3. **She creates a sync** of `public.tools` into `/Fleet/raw/tools`, every 6 hours. Data Connection creates the empty
   dataset, commits `syncs/tools.py` to the workspace, and creates the Forge schedule (§9). The commit's check
   publishes the recipe for `tools`, with Fleet DB as its input: the sync is ready a few seconds later.
4. **It runs.** At 06:00 the schedule starts a build of `tools`, **as Ana**, so the dataset says "Updated by Ana", as
   in Foundry. Its one job is a code-workspace job like any other: the runtime checks out the commit, asks Data
   Connection for Fleet DB's config and credential with the job's token, and runs the transform, which reads
   `public.tools` and writes the dataset.

Ana never has a grant on Fleet DB login, the credential: **the source is her permission**, and its credential is
reached through it (§8).

The workspace's files after step 3:

```
src/connector/postgres.py      the connector: connect, read a table, read a query, explore     (the template's)
src/connector/probes.py        test, explore, preview                                           (the template's)
src/connector/source.py        SOURCE_RID = "ri.data-connection.main.source.…"                  (rendered per source)
src/connector/syncs/tools.py   the sync's transform                                             (rendered per sync)
pyproject.toml, uv.lock, quarry-ci.yml, tests/                                                  (the template's)
```

`syncs/tools.py`, rendered:

```python
from quarry.data_connection import Source
from quarry.transforms import Output, transform

from connector.postgres import read_table
from connector.source import SOURCE_RID


@transform.using(
    source=Source(SOURCE_RID),
    out=Output("ri.catalog.main.dataset.…"),
)
def tools(source, out):
    out.write_table(read_table(source, schema="public", table="tools"))
```

The function gets the source **revealed**: `source.config` (host, port, database) and `source.credential` (its
values, as `source.credential["password"]`). The source's config isn't in the code, so editing it commits nothing.

---

## 2. Model

| Thing | RID | Library resource? | What it is |
| --- | --- | --- | --- |
| **Source** | `ri.data-connection.main.source.…` | **yes**: in a folder, grants, trash | How to reach one external system |
| **Sync** | `ri.data-connection.main.sync.…` | no: its source's | What to copy, into which dataset |
| **The source's workspace** | `ri.code-workspace.main.workspace.…` | yes, in Data Connection's project | The connector's code and one transform per sync. Hidden |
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
    workspaceRid:    CodeWorkspace.Rid,             // new: its hidden workspace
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

One folder per system, a repository template like Holocron's ([holocron.md](holocron.md)): real files with `$$NAME$$`
placeholders, and a `template.yml` that says which files are rendered once per **instance**. A source's workspace
is rendered once, from its config; each sync is an instance.

```yaml
# repository-templates/postgres/template.yml
id: postgres
version: 1
displayName: Postgres
description: Tables and queries from a PostgreSQL database.

instance:
  - src/connector/syncs/$$SYNC_NAME$$.py

params:
  workspace: [SOURCE_RID]
  instance:  [SYNC_NAME, OUTPUT_RID, SYNC_CONFIG]       # SYNC_CONFIG: the sync's config, as JSON
```

The connector code is the template's, not the user's: Holocron-style, Data Connection rewrites it. Bumping a
template's `version` commits its shared files to every source's workspace, as Holocron does for its pipelines.

**The source definitions stay** (`libraries/integrations/*/definition.ts` and `credential.ts`): the forms are rendered
from them (the Config, the sync Config and the credential template, as JSON Schema), and the server validates
against them. Their `runtime.ts`, `core/runtime.ts`, `core/duckdb.ts` and `runtimes.ts` go.

The libraries a connector uses are the template's choice, in its `pyproject.toml`: psycopg and Polars for Postgres,
dlt for REST and SaaS sources (Apache 2.0). Airbyte's connectors aren't used: most are ELv2.

---

## 4. Creating a source

`POST /sources` as before, then:

1. Validate the config against the definition, check `read` on the credential, and save the source.
2. Grant Data Connection's account `write` on the credential, which revealing it takes (§8).
3. Create the workspace (`CodeWorkspaceService.createFromRepositoryTemplate`) as Data Connection's account, at
   `DataConnection.FS.getCodeWorkspacePath(source.rid)` in its project, with the source's RID. Save the workspace's
   RID on the source.

The source is **created first, probed after**: Test connection and Explore are on the source page, once its
workspace exists. Editing a source's config or credential changes the source only: its code reads them when it runs.

---

## 5. Syncs

**Creating one** (`POST /sources/:rid/syncs`):

1. Validate the config against the definition's sync Config, and create the empty output dataset (`write` on its
   folder).
2. Render the template's instance file with the sync's name, its dataset's RID and its config, and commit it to the
   workspace as Data Connection's account (`commitFiles`).
3. The commit's check runs: `uv sync`, the tests, then publishing. The recipe's input is the source, a new
   `forge.recipe_input` kind, `source`, at `write` ([forge.md](forge.md)). Publishing needs the pusher, Data
   Connection's account, to have `write` on the source: it's granted that on every source when the source is created.

Until that check has published the recipe, the sync shows as **publishing**, and a run waits for it. A check that
fails shows on the sync with its message.

**Running one** is building its dataset: `POST /sources/:rid/syncs/:syncRid/run` starts a Forge build of the output
dataset as the caller, forced (a sync reads no dataset, so Forge never sees it as out of date). Forge checks the
caller has `write` on the dataset and on the source, the recipe's input. The job is a code-workspace job: its
recipe's producer is the workspace, its input the source, its output the dataset, and its token the caller's, scoped
to those.

**The source, revealed.** Before starting the Python, the runtime calls
`POST /api/data-connection/sources/:rid/reveal` with the job's token. Data Connection:

1. accepts **job tokens only** (`via: 'forge-job'`): a user's own token is refused, so having the source never
   shows anyone its credential's values;
2. checks the token has `write` on the source: the job's scope has it only if its recipe reads the source;
3. reveals the source's credential as its own account, and returns the source's config and the credential's values.

The runtime passes them to the transform as its `Source` parameter; the Python never gets the token. Keychain audits
the reveal as Data Connection's account, with the job in its `via`.

**Editing a sync** re-renders and commits its file. **Deleting one** commits the file's deletion, so its recipe stops
being published.

---

## 6. Probes

A probe asks the source something while a user waits: test the connection, list its tables, preview one. Probes are
functions in the workspace, in the template's `probes.py`, declared like transforms but with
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
2. It runs probe `explore` in the type's probe environ: a Kubes environ from the runtime image, with the connector
   template's files and their environment, one per template version ([connectors.md](connectors.md), [kubes.md](kubes.md)).
3. The probe is one exec in it: `python -m quarry.data_connection.run explore`, with the arguments and the revealed
   source on stdin.
4. The function's return value comes back as JSON on stdout: Data Connection returns it. A raised error is the answer
   for `test` ("Connected" or the message), and a 424 for the others.

A probe is one process in a kept environ: about two seconds when it's asleep, less when it's awake. Airbyte runs `check` and `discover` in one container each.

---

## 7. Snapshot, append and state

The definition decides from the sync's config whether a run replaces the dataset's view (`snapshot`) or adds to it
(`append`). For Postgres: no `incrementalColumn` → snapshot, with one → append.

An append sync needs **state**: what it read up to, such as the incremental column's highest value. The transform
returns it, Forge keeps it with the job's output, and the next build of that output passes it back in, so the
connector stores nothing itself:

```python
@transform.using(source=Source(SOURCE_RID), out=Output("ri.catalog.main.dataset.…"))
def tools(source, out, state: str | None):
    rows, cursor = read_table(source, schema="public", table="tools", after=state, cursor="updated_at")

    out.append_table(rows)

    return cursor
```

Not in the transforms API yet: `TransformOutput.append_table`, a transform's state, and Forge keeping it per output.
State is opaque outside the connector: a REST connector could keep a page token, a file connector the last file name.

---

## 8. Permissions

**Data Connection's account** is an internal user, like Holocron's (`Identity.InternalUser`), and the only one
granted on **its project**, so no member sees the workspaces: `DataConnection.ACCOUNT` and `DataConnection.PROJECT_RID`,
seeded by its migration. It creates the workspaces, commits to them, and reveals credentials. **It never runs a
build**: syncs run as the person who started them, or the schedule's owner, so a dataset's "Updated by" is a person.

Who acts as whom, for Ana's Fleet DB and its `tools` sync: setting up is the account's, running is Ana's.

```mermaid
sequenceDiagram
    actor Ana
    participant DC as Data Connection
    participant CW as Code Workspace
    participant Forge
    participant RT as Runtime job
    participant KC as Keychain

    Note over Ana,KC: Setting up, as the Data Connection account
    Ana->>DC: create source Fleet DB, then sync tools
    DC->>DC: checks Ana: write on folder, read on credential, write on source
    DC->>KC: grant the account write on the credential
    DC->>CW: as the account: create the workspace, commit syncs/tools.py
    CW->>Forge: check run, pushed by the account: publish the recipe (input Fleet DB at write)

    Note over Ana,KC: Running, as Ana
    Ana->>Forge: build tools (Run, or her schedule at 06:00)
    Forge->>Forge: checks Ana: write on tools, write on Fleet DB
    Forge->>RT: job with Ana's token, scoped to the recipe
    RT->>CW: fetch the commit with Ana's token (read on the workspace)
    RT->>DC: reveal Fleet DB with the job token
    DC->>DC: a job token? its scope has write on Fleet DB?
    DC->>KC: reveal the credential, as the account
    KC-->>DC: values
    DC-->>RT: config and credential values
    RT->>RT: Python transform reads public.tools (no token)
    RT->>Forge: writes tools with Ana's token
    Note over Forge: tools: Updated by Ana
```

**The source is the permission.** As in Foundry, nobody using a source needs a grant on its credential: they need a
level on the source, and its credential is revealed through it, to Quarry's code only.

| Who | Needs | Why |
| --- | --- | --- |
| Creating a source | `write` on the folder, `read` on the credential | `read` lets Quarry's own code use a credential, as for any source |
| Data Connection's account | `write` on each source's credential, and on each source | it reveals the credential (Keychain's `reveal` is `write`), and it pushes the commits that publish recipes reading the source at `write`. Granted when the source is created or its credential changes, while the user saving it has access |
| Running a sync, or a schedule's owner | `write` on the source and the output dataset | Forge checks the outputs, and every input at its action |
| The same person | `read` on the workspace | the job's token is theirs, capped by the recipe's scope, which reads the producer: the runtime fetches the code with it |
| Probing | `read` on the source | Data Connection reveals the source for the probe |

**`read` on the workspace follows the source:** whoever has `write` on a source can read its workspace, so its
syncs' jobs can fetch their code. It stays hidden: the workspace sits in Data Connection's project, which they can't
browse. How Gatekeeper expresses it is open (§11).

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

| Today | After |
| --- | --- |
| `libraries/integrations/*/runtime.ts`, `core/runtime.ts`, `core/duckdb.ts`, `runtimes.ts` | `repository-templates/<system>/`, in Python |
| The data-connection runtime image, its Forge runtime type (`data-connection`), and Data Connection's publisher | The code-workspace runtime; recipes published by the workspace's checks |
| `SourceProbes`: DuckDB in the server process, the credential decrypted there | Probes in the type's Kubes environ, the source revealed by Data Connection |
| A sync's recipe reads its credential | A sync's recipe reads its source: `forge.recipe_input` kind `source` |
| `Sync.schedule`, `enabled` | Forge schedules on the dataset |
| The state an append run kept in the source runtime | A transform's state, kept by Forge (§7) |

**To build, in order:**

1. The transforms API: `append_table` and a transform's state, and Forge keeping state per output.
2. The source as an input: `quarry.data_connection.Source`, the `source` recipe input kind, the reveal route
   accepting job tokens only (nothing restricts a route by `via` today), and the runtime revealing it.
3. Data Connection's account and project; a source's workspace, created from `repository-templates/postgres/`; a sync
   as an instance file; the grants in §8.
4. Probes: `@probe` in `quarry.data_connection` and its `run` entry point, run in Kubes environs (built 2026-12-02).
5. Removing the TypeScript runtimes and the data-connection runtime image (done 2026-12-02).

---

## 11. Open questions

- **"Computed by" shows the hidden workspace** (seen 2026-11-29, to fix later). A sync's dataset reads "Derived
  dataset, computed by" the source's workspace, because the check publishes with the workspace as the recipe's
  `producer_rid`. Holocron's merge datasets already show its pipeline workspace the same way. The producer does two
  jobs: whom the recipe belongs to (what the page shows, which recipes a publish replaces), and where the code is (the
  job gets `read` on it). Proposed split:
  - the producer is the owning resource: the source, the object type, or the workspace for a user's own transforms;
  - the code stays in `runtimeConfig.workspaceRid` and `commit`, and `getJobScope` adds `read` on that workspace;
  - the publish step takes a producer (`producer: $$SOURCE_RID$$` in the template's `quarry-ci.yml`), defaulting to
    the workspace, and the publisher checks the pusher's `write` on it.
- **`read` on a source's workspace for whoever has `write` on the source:** a grant Data Connection keeps in step with
  the source's grants, or a Gatekeeper rule that one resource's access follows another's.
- **How `transform.using` takes a `Source`** without `quarry.transforms` importing `quarry.data_connection`: one
  declaration type in `quarry.foundations` (a resource input, with its kind and action) that `KeychainCredential`
  and `Source` both are, so the manifest lists them alike.
- **A check that fails on a template update:** every source's workspace gets the commit, so one broken template
  version breaks every sync of that system until the next.
- **Deletes in append mode:** a soft-delete column in the source, periodic snapshot reconciliation, or CDC (Postgres
  logical replication).
- **Schema drift:** fail the run, evolve, or record and warn. Leaning: additive changes evolve, type changes fail.
- **What `discover` reveals:** someone who can only see that a source exists also sees its host, database and the
  syncs' configs. Should those need `read`?
- **Large initial loads:** chunked by key range into one transaction, or several appends.
- **Explore lists Postgres's system catalogs** (`pg_catalog`, `information_schema`): the connector's `list_tables`
  should leave them out.
