# Holocron

[Ontology Semantic](ontology.md) owns the type definitions. [Kinetics](kinetics.md) executes actions.
[Holocron](../../applications/holocron/microservice/src) runs the indexing pipelines.
[Ontology Storage](../../applications/ontology-storage/microservice/src) owns the edit queue and index generations.

Holocron keeps the live index for each object type up to date from two sources of truth:

- the **backing dataset**, which a pipeline (a sync, a transform) owns;
- the **edits** users make through actions (Kinetics), which can't be written into the backing dataset, since the
  next run of its pipeline would overwrite them.

An object is its row in the backing dataset with its edits applied, in order.

Ontology Semantic records definition changes through the [transactional outbox](durable-queues.md).
[Holocron's object type listener](../../applications/holocron/microservice/src/listeners/object-type-changed.processor.ts)
handles creation, retry and replacement on the same queue. It loads the current definition as a service,
grants Holocron's account access and provisions the pipeline. Semantic can save definitions without
loading Holocron. Holocron reads object and link metadata through `OntologySemanticService`.

A new object type starts `pending`. Holocron reports `initialized` after provisioning the first pipeline
or `failed` with a message. The listener acknowledges a failed setup once Semantic has saved the failure.
A user retry resumes version one with the same RID, workspace and datasets. The initial setup status is
independent of pipeline runs. Replacing an initialized definition leaves it initialized and the current
generation live while its replacement builds.

The [link type listener](../../applications/holocron/microservice/src/listeners/link-type-changed.processor.ts)
refreshes lookup indexes on the previous and current endpoints, including intermediary types.
A type without a live generation gets its indexes during promotion.

How an object reaches a read: edits go to the queue and straight onto the live generation, and each indexation
folds the queue into the merged dataset and loads a new generation.

```mermaid
flowchart LR
    subgraph sources["Two sources of truth"]
        backing["Backing dataset"]
        action["An action<br/>(Kinetics)"]
    end

    subgraph main["Main database"]
        queue[("ontology_storage.edit_queue<br/>numbered per type, per action")]
    end

    subgraph holocronProject["Holocron's project (only its account sees it)"]
        edits[("edits dataset<br/>edits-N.parquet")]
        merge["merge job<br/>backing + every edit"]
        merged[("v#lt;N#gt;/merged<br/>one row per object")]
        generation["generation job<br/>open · load · commit"]
    end

    subgraph index["Index database"]
        live[("live generation<br/>objects.ot_…_g#lt;n#gt;")]
        next[("next generation<br/>g#lt;n+1#gt;")]
    end

    action -- "storage.editQueue.append" --> queue
    action -- "storage.generations.applyEdits" --> live
    queue -- "drain (indexation step 1)" --> edits
    backing --> merge
    edits --> merge
    merge --> merged
    merged --> generation
    generation -- "INSERT … SELECT" --> next
    queue -. "catch-up edits at commit" .-> next
    next -- "commit promotes the new generation" --> live
```

## 1. A worked example

`Operative`, backed by `operatives_clean` (primary key `id`). Its live generation is `ot_…_g3`, built from
`operatives_clean` at version 12.

1. **An action edits an object.** "Suspend operative" modifies `o-7` (`status: SUSPENDED`). Kinetic calls
   `storage.editQueue.append`, which assigns sequence 41 for `Operative`. Kinetic then calls
   `storage.generations.applyEdits` to update `g3`. A read now sees `o-7` suspended.
2. **The backing dataset gets a new version.** A sync commits `operatives_clean` version 13. Datasets'
   `DatasetUpdated` reaches Holocron, which starts an **indexation**:
   1. **Drain:** the queued edits, sequence 41 included, are appended to the type's `edits` dataset as one version
      (`edits-41.parquet`), then deleted from the queue.
   2. **Build:** one Forge build of the pipeline's two recipes. The **merge** job reads `operatives_clean` (v13) and
      every edit in `edits`, and writes `v1/merged`: one row per object, with the edits applied. The **generation**
      job then opens `g4`, loads `v1/merged` into it, and commits it.
3. **Meanwhile, another action** suspends `o-9` (sequence 42). It's queued and applied to `g3`, the live generation.
   It isn't in `v1/merged`, which was built from a drain that ended at 41.
4. **The commit catches up.** Under the type's lock, the commit reads the edits still queued (42), applies them to
   `g4` and points `ontology_storage.generation` at `g4`. Both versions have `o-9` suspended.
5. The committed promotion wakes the retired generation sweep to remove `g3` independently of the build.


```mermaid
sequenceDiagram
    autonumber
    participant K as Kinetics
    participant H as Holocron
    participant Q as edit queue
    participant F as Forge (merge, generation)
    participant I as index database
    participant S as Storage sweep

    Note over I: g3 live, built from operatives_clean v12
    K->>Q: queue suspension of o-7, sequence 41
    K->>I: apply to g3 (one transaction)
    Note over H: operatives_clean v13 committed, DatasetUpdated
    H->>Q: drain up to 41 into edits-41.parquet
    H->>F: forced build of merge, then generation
    F->>F: merge v13 + every edit into v1/merged
    F->>I: open g4, load v1/merged
    K->>Q: queue suspension of o-9, sequence 42
    K->>I: apply to g3, the live one
    F->>I: populate search for g4
    H->>I: register the component containing g4
    F->>I: build its pgGraph index
    F->>H: generation commands finished
    H->>I: Apply 42 to g4 under the type's lock
    Note over H,I: Promotion commits with g4 live and g3 retired
    H--)S: Wake after commit
    S->>I: Drop g3 and delete its search rows
```

## 2. The parts

| Part | What | Where |
|---|---|---|
| **Edit queue** | `ontology_storage.edit_queue`: every edit not yet drained, in order. `ontology_storage.edit_counter`: each type's last sequence (§3) | main database, `ontology_storage` schema |
| **Pipeline** | per object type: a Code Workspace (`Pipeline`) with one file per pipeline version, its `edits` dataset, and a merged dataset per version (`v<N>/merged`). `holocron.pipeline` holds its latest version, the version the index serves, and the latest run's status | Holocron's project, `/Holocron/<ontology>/Object types/<object type>/`, which only Holocron's account can see ([lineage.md](lineage.md) §3) |
| **Recipes** | **merge** (Python, `holocron-pipelines`): backing dataset + `edits` → `v<N>/merged`, published by the workspace's check run. **generation** (Holocron's runner, loading in `python-transforms`): `v<N>/merged` → the object type, published by `PipelineService` | Forge |
| **Tabular storage** | Ontology Storage manages a PostgreSQL table per generation | the index database (`postgres-ontology-index`), apart from the main one |
| **Generations** | `Ontology.Generation`, in `ontology_storage.generation`: each build of a type, numbered per type and never reused, its status (`open`, `live`, `retired`, `aborted`), the open one's lease, the job that opened it and the dataset version it was built from. `GenerationService` | main database, `ontology_storage` schema |
| **Generation tables** | `objects.ot_<uuid>_g<n>`: generation *n*'s objects in the tabular index. The index server holds nothing else: its `tabular_index` schema keeps only its migrations' history | the index database |

Holocron's account (`Holocron.ACCOUNT`) owns the project, commits the pipelines and runs their builds. When a type is
created or saved, `ensureGrants` gives it read on the backing dataset and write on the object type, which the creator
may not be able to grant themselves.

## 3. Edits

An **edit** (`Ontology.Edit`) is one change to one object: `create` (the object, replacing a backing row), `modify`
(only the properties it names; `null` empties one), or `delete`.

- **Appended per action, all or nothing.** `EditQueueService.append` writes an action's edits in one transaction,
  type by type in RID order.
- **Numbered per object type, per action.** For each type it edits, the action takes the type's next sequence: an
  upsert on `ontology_storage.edit_counter`, which locks the row until the action commits. All of that action's edits to that
  type share the number. The type's next action waits, so a type's sequences commit in order with no gaps, and a
  rollback gives its number back. `UNIQUE (object_type_rid, sequence, primary_key)`: one edit per object per action.
- **Applied at once, in one transaction.** `GenerationService.applyEdits` applies an action's edits to each type's
  live generation together: a read sees the whole action or none of it. Every type's family is locked first, in RID
  order, so two actions on the same types wait instead of deadlocking, and none lands on a generation a commit is
  replacing. A type never indexed has no live generation: its first build takes the edits in.
- **Kept until drained.** The queue holds every edit until an indexation drains it into the `edits` dataset, so the
  next merge includes it.

```mermaid
sequenceDiagram
    participant K as OntologyKineticService
    participant Q as Storage edit queue (main database)
    participant I as Storage generations (index database)

    K->>Q: append drafts
    Note over Q: Assign sequences and persist all edits in one transaction
    Q-->>K: stored edits
    K->>I: applyEdits(object types, stored edits)
    Note over I: Lock the affected types in RID order and apply edits to their live generations
    Note over Q: the edits stay queued until an indexation drains them
```

An action has no row or RID of its own, so a type's edits aren't linked to another type's edits from the same action:
no action log, no undo yet.

## 4. Indexation

`ObjectTypeIndexService.startIndexation`, as Holocron's account:

1. **Drain** (`drainEditQueue`): the queued edits, oldest first, appended to `edits` as one Parquet file named after
   the newest sequence, `N` (`edits-<N>.parquet`), committed; then the queue's edits up to `N` deleted. Appends to a
   type commit in sequence order, so every edit up to `N` is in. A crash between the two appends them again next run,
   and the merge drops duplicate edit RIDs. Nothing queued: nothing appended.
2. **Start** (`PipelineService.start`): one **forced** Forge build of the latest version's merged dataset and the object
   type. Forced, because only datasets go stale: an unforced build would drop the generation job. The pipeline goes
   `indexing`, with the build's RID.
3. **Merge job:** the backing dataset as it is now, plus every edit ever drained, gives `v<N>/merged`. It runs in full
   each time (`holocron_pipelines.merge`).
4. **Generation job:** §5.

### What starts one

| Trigger | Listener |
|---|---|
| A new version of a backing dataset on main | `BackingDatasetUpdatedProcessor`, on Datasets' `DatasetUpdated`: every type it backs (`listBackedBy`, cached) |
| The latest version's merge recipe published (a new type, a schema change) | `RecipeChangedProcessor`, on Forge's `RecipeChanged` |
| By hand | `POST /api/ontology/object-types/:rid/indexation` (write on the type) |

```mermaid
flowchart TB
    updated["DatasetUpdated<br/>a backing dataset's new version"] --> start
    published["Forge RecipeChanged<br/>the latest merge recipe published"] --> start
    manual["POST …/:rid/indexation<br/>by hand"] --> start

    start["startIndexation<br/>as Holocron's account"] --> drain["drain the edit queue<br/>into the edits dataset"]
    drain --> run["one forced Forge build<br/>pipeline: indexing"]
    run --> mergeJob["merge job"] --> genJob["generation job"]

    genJob -- "committed" --> indexed["pipeline: indexed"]
    genJob -- "a job failed (JobFailed)" --> failed["pipeline: failed"]
    run -- "build canceled (BuildCanceled)" --> canceled["pipeline: failed, as canceled"]
```

A save that changes what the pipeline reads (the backing dataset, the primary key, the properties) makes a **new
pipeline version**, `v<N+1>`: its file committed to the workspace, its merged dataset, its generation recipe
republished. Its check run publishes its merge recipe, which starts its first indexation; that generation is its
takeover. A save of a name or an icon makes none.

Each generation recipe stores the object type as it was published and the pipeline version it belongs to.
Reindexing the same version reuses that recipe. If v2 is published while a v1 job is queued or loading,
the v1 job still opens and commits its table with v1's columns and primary key. Its promotion records
`liveVersion = 1` and leaves `latestVersion = 2` intact.

**Every 6 hours**, the sweep `holocron.sweep.edit-queues` (`HolocronService.sweepEditQueues`, [jobs.md](jobs.md) §4) starts
an indexation for each object type with edits still queued, so they reach its merged dataset even when nothing else
triggers one. A type with none is left alone. One that can't start (being built, trashed) is logged and tried again on
the next sweep; the others go on.

### How a run ends

| Outcome | Pipeline |
|---|---|
| The generation committed | `indexed` (`storage.generations.commit` → `pipeline.setIndexed`) |
| A job of its latest run failed | `failed`, with the job's message (`JobFailedProcessor`, on Forge's `JobFailed`) |
| Its build canceled | `failed`, as canceled (`BuildCanceledProcessor`, on Forge's `BuildCanceled`) |

A job of an older run, or of a build no pipeline runs, changes nothing.

## 5. Generations

Holocron's [runner](../../applications/holocron/microservice/src/services/forge-job-runner/) opens
the generation and runs [two commands](forge-runtimes.md) in one Forge pod. The first loads the
table and populates search. The second builds the graph. Both issue SQL directly to the index
database using the generation's temporary login.

Forge checks write access to the object type when it plans the build. The runner uses the job's identity to
read the pinned merged dataset. The merge has already renamed columns to the property API names, so the loader
uses those names even when the backing dataset uses different ones. The runner reads the current link keys
when preparing lookup indexes.
Storage requires the open generation's lease to commit or abort, so cleanup can proceed even if the type is trashed.

Ontology Storage's [GenerationService](../../applications/ontology-storage/microservice/src/services/generation/generation.service.ts)
manages leases, selects live generations and coordinates table writes through
[TabularService](../../applications/ontology-storage/microservice/src/services/tabular/tabular.service.ts).
When replacing an open generation, Holocron checks the previous Forge job while Storage holds the lock.
After the load, Python populates the [shared search table](ontology-query.md#6-shared-paradedb-index)
for the open generation before taking the promotion lock. A trigger keeps it current through catch-up edits and live writes. The lease is checked again inside the lock. When promoting a generation,
Storage reads the pending edits through its own
[EditQueueService](../../applications/ontology-storage/microservice/src/services/edit-queue/edit-queue.service.ts)
under that same lock. Only Holocron's dataset drain removes edits from the queue.

`GenerationRepository` stores the records and acquires the **family lock**, an advisory lock
on (type, branch) in the main database, taken first by an open, a commit, an abort and an action's apply, so they
never cross. The index server's work runs in its own transactions inside the lock's: what it changes in the main
database lands when the lock's transaction commits.

| Step | Who | What happens |
|---|---|---|
| **Open** | the runner, `storage.generations.open` | An open generation still there was given up on (next paragraph): ended first. Then the type's next number (never reused, so it can skip one aborted), recorded as `open` with the job and a new **lease**; its empty table `ot_…_g<n>`, a column per property, keyed by the primary key; a six-hour login scoped to loading and indexing it. Returns the connection and the lease |
| **Load** | the job's pod, `quarry.holocron.generation` | DuckDB (its postgres extension baked into the image) attaches the index database with that login and runs one `INSERT … SELECT` from the merged dataset's Parquet (signed URLs, in the handoff) |
| **Index** | the same pod | Populate search, then build the component registered by the runner. Both calls use the job login |
| **Commit** | the runner, after both commands exit 0: `storage.generations.commit` | 409 unless the lease is the open generation's. Under the lock: the catch-up edits applied (those still queued, made after the drain), a Postgres lookup index on each key its link types keep in its objects (a foreign key on its side, an intermediary's two: `LinkTypeService.getKeyProperties`), so following a link backwards is an index lookup, `analyze`, the loader's login dropped; then the record goes `live` with its source and the old one `retired`. Storage publishes the prepared graph bindings with the tabular changes. After commit, Storage wakes the retired generation sweep |
| **Abort** | the runner, on a non-zero exit or a broken stream: `storage.generations.abort` | 409 unless the lease is the open generation's. The record `aborted`, its loader cut off, its table and login dropped. The live generation stays live. Works on a type trashed meanwhile |

**An open generation an open finds** can only be left by a job Forge has given up on: the generation job's build
holds the object type's output lock, so two builds of a type never run at once. The newcomer takes over:

1. If the opener is another job Forge still runs, that broke: the open is refused, loudly. The same job on a later
   attempt is a retry of itself.
2. The old record goes `aborted`: its lease no longer answers, so the old runner's late commit or abort is a 409.
3. Its login is refused (`NOLOGIN`, committed first, so it can't reconnect), then its sessions are ended
   (`pg_terminate_backend`, which needs `pg_signal_backend`): a load still running rolls back and lets go of the
   table's lock.
4. Its table and login are dropped, and the newcomer opens its own, under the next number.

```mermaid
stateDiagram-v2
    [*] --> Open: open, next number, table and loader login (6 h), lease
    Open --> Loading: DuckDB attaches with the login
    Loading --> Indexing: populate search and build graph
    Indexing --> Aborted: either index fails
    Indexing --> Live: commit with the lease, catch-up edits applied under the lock
    Live --> Retired: a newer generation goes live
    Loading --> Aborted: the load exits non-zero, the runner aborts with its lease
    Open --> Aborted: the runner died, the next open replaces it
    Loading --> Aborted: the runner died, the next open replaces it, its sessions ended
    note right of Aborted
        Its lease no longer answers,
        so a late commit or abort is a 409.
    end note
    Aborted --> [*]
    Retired --> [*]: sweep removes physical data
```

The runner aborts by itself when either command exits non-zero (the job fails with the end of its stderr) or the stream
breaks (it rethrows, and Forge fails the attempt).

**Retired generations.** When a promotion retires a generation, Storage pings
`ontology-storage.sweep.retired-generations` after the workspace transaction commits. The sweep also runs
every 12 hours. It reads the live generation numbers on `main` and compares them with the physical tables.
The sweep unregisters unused projections and skips tables referenced by active graphs.
Graph readers hold a shared table lock on the bindings, so cleanup
waits until their snapshots finish.

Storage sets a one-second lock timeout when dropping a generation table during creation, abort or cleanup.
The sweep gives each drop its own transaction to remove the table, its search rows and any remaining
loader role. A failed drop leaves the table for the next sweep.
The workspace keeps the generation history. Forge can report success as soon as promotion commits.

### Graph indexing

The [generation job](../../libraries/quarry-python/src/quarry/holocron/generation.py) builds both
indexes in the existing Forge recipe. Its output remains the object type.
[GenerationMiddleware](../../applications/holocron/microservice/src/services/forge-job-runner/generation.middleware.ts)
uses the recipe's object type and private generation in place of its live version. Other members
of the component come from their current live generations.

```mermaid
flowchart TD
    Open["Runner opens a private generation"] --> Load["Python loads the merged dataset"]
    Load --> Search["Pod populates search and installs the edit trigger"]
    Search --> Graph["Holocron registers the component and assigns it to the login"]
    Graph --> Ready["Pod builds the private pgGraph projection"]
    Ready --> Exit["Storage verifies graph readiness"]
    Exit --> Commit["Apply pending edits and publish graph bindings"]
    Commit --> Live["Commit the generation and mark the pipeline indexed"]
    Load -->|Failure| Abort["Abort the open generation"]
    Search -->|Failure| Abort
    Graph -->|Failure| Abort
    Ready -->|Failure| Abort
```

Bulk loads and search population run independently. A PostgreSQL session lock serializes graph
preparation through promotion, so a concurrent generation plans against the previous job's result.
Registration and build require separate transactions. The lock also keeps cleanup away from prepared
graphs. A build failure leaves the previous generation and graph active.

[Migration 006](../../applications/ontology-storage/microservice/migrations/tabular_index/006_generation_indexes.sql)
binds the login to its source and projection in `objects.generation_job`. Both SQL functions take
zero arguments and resolve the job by `session_user`. pgGraph checks that login's privileges, so
the graph function grants and revokes source reads and graph build permission in the same transaction.
The login cannot read neighboring tables outside the function. Commit and abort remove the binding
and drop the login.

Storage applies catch-up edits, builds lookup indexes and updates graph bindings in one tabular
transaction. The workspace generation record commits separately under the family lock.
The [link-change listener](../../applications/holocron/microservice/src/listeners/link-type-changed.processor.ts)
refreshes affected components directly when only the mapping changes. This includes both former and
new endpoints so splits and merges can be published together.

Storage removes retired graph registrations and source tables. [pgGraph 1.2.1](https://github.com/Evokoa/pgGraph/blob/v1.2.1/docs/user_guide/build-and-persistence.mdx)
retains artifact directories after a named graph is dropped. Account for these files when sizing disk.


**Lookup indexes follow link types.** A generation's lookup indexes are named after their column,
`ot_…_g<n>_k<hash>` (the column's SHA-1, 8 characters), so the indexes a table has say which keys they cover. A link
type's create or replace syncs the live generation of each object type it names (on a replace, the ones it named before too):
the keys `getKeyProperties` gives now are compared with the table's indexes, and the missing ones built with
`CREATE INDEX CONCURRENTLY`, the stale ones dropped with `DROP INDEX CONCURRENTLY`, outside any transaction and without
the family lock, so reads and actions on the type go on meanwhile. An index a failed build left invalid is built again.
A type never indexed has nothing to sync. A failed sync is logged, not thrown: the save stands, and the type's next
commit builds its indexes whole.

**Reading what's live:** `getLiveGenerations` gives each type's live generation and the job that built it; `null` for
a type never indexed on the branch.

## 6. Failure cases

| What fails | What's left | What happens |
|---|---|---|
| An action's apply on the index | the action's edits queued (the append commits first), none applied: the apply is one transaction | the action's call fails, but its edits stay queued, and the next indexation takes them in |
| The drain, between committing `edits` and deleting from the queue | the edits in both | appended again next run; the merge drops duplicate RIDs |
| The merge job | no generation opened | the pipeline `failed`; the live generation keeps serving |
| The load, runner alive | the runner aborts the open generation | the pipeline `failed`; the live generation keeps serving |
| The server dies mid-job (and the runner with it) | the open generation and its login, until the type's next open | the silent-jobs sweep fails the job ([forge.md](forge.md) §4) and the pipeline goes `failed`. The next open replaces the generation (§5) |
| A generation job retried (`jobRetryCount > 0`) | the failed attempt's open generation | the next attempt's open replaces it |
| The server stops after promotion or a drop fails | the retired table and its search rows | the next sweep retries without waiting for another build |

## 7. Known gaps

- **Join-dataset link types aren't indexed:** their pairs are a dataset of their own. The index reserves a prefix for
  them (`lt_`), but which index serves link reads is undecided (the graph index loads join datasets directly).
- **Lookup indexes a save misses:** trashing a link type syncs nothing (Library doesn't tell Ontology). A commit reads its keys before it takes the lock,
  so a link type saved while a generation commits can leave that generation without the new index. Each is settled
  by the type's next commit.
- **Which edits a generation holds** isn't recorded: only the `edits-<N>.parquet` file name says where its drain ended.
- **A dead runner's generation lingers** until the type's next open: nothing ends it sooner. Its login stops working
  after 6 hours.
