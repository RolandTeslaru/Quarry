# Holocron

_As built, 2026-11-28. Supersedes [kinetics.md](kinetics.md) §5 (indexation) and the deleted `edit-store.md`._

**Holocron** is the ontology's object storage. It keeps each object type's objects in an **index** that reads serve
from, and keeps that index up to date from two sources of truth:

- the **backing dataset**, which a pipeline (a sync, a transform) owns;
- the **edits** users make through actions (Kinetics), which can't be written into the backing dataset, since the
  next run of its pipeline would overwrite them.

An object is its row in the backing dataset with its edits applied, in order. Holocron is part of the Ontology
application (`applications/ontology/microservice/src/services/holocron`), reached as `HolocronService`.

How an object reaches a read: edits go to the queue and straight onto the live generation, and each indexation
folds the queue into the merged dataset and loads a new generation.

```mermaid
flowchart LR
    subgraph sources["Two sources of truth"]
        backing["Backing dataset"]
        action["An action<br/>(Kinetics)"]
    end

    subgraph main["Main database"]
        queue[("holocron.edit_queue<br/>numbered per type, per action")]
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

    action -- "appendEdits: queued first" --> queue
    action -- "then applied at once, one transaction" --> live
    queue -- "drain (indexation step 1)" --> edits
    backing --> merge
    edits --> merge
    merge --> merged
    merged --> generation
    generation -- "INSERT … SELECT" --> next
    queue -. "catch-up edits at commit" .-> next
    next -- "commit: becomes live, old dropped" --> live
```

## 1. A worked example

`Operative`, backed by `operatives_clean` (primary key `id`). Its live generation is `ot_…_g3`, built from
`operatives_clean` at version 12.

1. **An action edits two objects.** "Suspend operative" modifies `o-7` (`status: SUSPENDED`). Kinetics hands the edit
   to `HolocronService.appendEdits`, which appends it to the **edit queue** as sequence 41 of `Operative`, then
   applies it to `g3` at once. A read now sees `o-7` suspended.
2. **The backing dataset gets a new version.** A sync commits `operatives_clean` version 13. Catalog's
   `DatasetUpdated` reaches Holocron, which starts an **indexation**:
   1. **Drain:** the queued edits, sequence 41 included, are appended to the type's `edits` dataset as one version
      (`edits-41.parquet`), then deleted from the queue.
   2. **Build:** one Forge build of the pipeline's two recipes. The **merge** job reads `operatives_clean` (v13) and
      every edit in `edits`, and writes `v1/merged`: one row per object, with the edits applied. The **generation**
      job then opens `g4`, loads `v1/merged` into it, and commits it.
3. **Meanwhile, another action** suspends `o-9` (sequence 42). It's queued and applied to `g3`, the live generation.
   It isn't in `v1/merged`, which was built from a drain that ended at 41.
4. **The commit catches up.** Under the type's lock, the commit reads the edits still queued (42), applies them to
   `g4`, points the bookkeeping at `g4`, and drops `g3`. Reads switch from `g3` to `g4`
   with `o-9` suspended in both: nothing is lost in the swap.


```mermaid
sequenceDiagram
    autonumber
    participant K as Kinetics
    participant H as Holocron
    participant Q as edit queue
    participant F as Forge (merge, generation)
    participant I as index database

    Note over I: g3 live, built from operatives_clean v12
    K->>H: suspend o-7
    H->>Q: append edit, sequence 41
    H->>I: apply to g3 (one transaction)
    Note over H: operatives_clean v13 committed, DatasetUpdated
    H->>Q: drain up to 41 into edits-41.parquet
    H->>F: forced build of merge, then generation
    F->>F: merge v13 + every edit into v1/merged
    F->>I: open g4, load v1/merged
    K->>H: suspend o-9
    H->>Q: append edit, sequence 42
    H->>I: apply to g3, the live one
    F->>H: commit g4
    H->>I: under the type's lock: apply 42 to g4, point at g4, drop g3
    Note over I: g4 live with o-7 and o-9 suspended
```

## 2. The parts

| Part | What | Where |
|---|---|---|
| **Edit queue** | `holocron.edit_queue`: every edit not yet drained, in order. `holocron.edit_counter`: each type's last sequence (§3) | main database, `holocron` schema |
| **Pipeline** | per object type: a Code Workspace (`Pipeline`) with one file per pipeline version, its `edits` dataset, and a merged dataset per version (`v<N>/merged`). `holocron.pipeline` holds its latest version, the version the index serves, and the latest run's status | Holocron's project, `/Holocron/<ontology>/Object types/<object type>/`, which only Holocron's account can see ([lineage.md](lineage.md) §3) |
| **Recipes** | **merge** (Python, `holocron-pipelines`): backing dataset + `edits` → `v<N>/merged`, published by the workspace's check run. **generation** (Holocron's runtime): `v<N>/merged` → the object type, published by `PipelineService` | Forge |
| **Object database** | `ObjectDatabaseService`: each object type's index. Tabular only, for now: a Postgres table per generation | the index database (`postgres-ontology-index`), apart from the main one |
| **Generations** | `objects.ot_<uuid>_g<n>`: one table per build of a type. `bookkeeping.index` says which is live, what it was built from (dataset and version) and by which job | the index database |

Holocron's account (`Holocron.ACCOUNT`) owns the project, commits the pipelines and runs their builds. When a type is
created or saved, `ensureGrants` gives it read on the backing dataset and write on the object type, which the creator
may not be able to grant themselves.

## 3. Edits

An **edit** (`Ontology.Edit`) is one change to one object: `create` (the object, replacing a backing row), `modify`
(only the properties it names; `null` empties one), or `delete`.

- **Appended per action, all or nothing.** `EditQueueRepository.append` writes an action's edits in one transaction,
  type by type in RID order.
- **Numbered per object type, per action.** For each type it edits, the action takes the type's next sequence: an
  upsert on `holocron.edit_counter`, which locks the row until the action commits. All of that action's edits to that
  type share the number. The type's next action waits, so a type's sequences commit in order with no gaps, and a
  rollback gives its number back. `UNIQUE (object_type_rid, sequence, primary_key)`: one edit per object per action.
- **Applied at once, in one transaction.** `ObjectDatabaseService.applyEdits` applies an action's edits to each type's
  live generation together: a read sees the whole action or none of it. Every type's family is locked first, in RID
  order, so two actions on the same types wait instead of deadlocking, and none lands on a generation a commit is
  replacing. A type never indexed has no live generation: its first build takes the edits in.
- **Kept until drained.** The queue holds every edit until an indexation drains it into the `edits` dataset, so the
  next merge includes it.

```mermaid
sequenceDiagram
    participant A as action (Kinetics)
    participant H as HolocronService
    participant Q as edit queue (main database)
    participant I as live generations (index database)

    A->>H: appendEdits(object types, drafts)
    rect rgba(110, 140, 200, 0.15)
        Note over H,Q: one transaction, all or nothing
        H->>Q: per type in RID order, take the next sequence (edit_counter row locked until commit)
        H->>Q: insert the edits, one per object
    end
    rect rgba(90, 170, 120, 0.15)
        Note over H,I: one transaction, every type's family locked in RID order
        H->>I: apply each type's edits to its live generation
    end
    Note over Q: the edits stay queued until an indexation drains them
```

An action has no row or RID of its own, so a type's edits aren't linked to another type's edits from the same action:
no action log, no undo yet.

## 4. Indexation

`ObjectTypeMethods.startIndexation`, as Holocron's account:

1. **Drain** (`drainEditQueue`): the queued edits, oldest first, appended to `edits` as one Parquet file named after
   the newest sequence, `N` (`edits-<N>.parquet`), committed; then the queue's edits up to `N` deleted. Appends to a
   type commit in sequence order, so every edit up to `N` is in. A crash between the two appends them again next run,
   and the merge drops duplicate edit RIDs. Nothing queued: nothing appended.
2. **Run** (`PipelineService.run`): one **forced** Forge build of the latest version's merged dataset and the object
   type. Forced, because only datasets go stale: an unforced build would drop the generation job. The pipeline goes
   `indexing`, with the build's RID.
3. **Merge job:** the backing dataset as it is now, plus every edit ever drained, gives `v<N>/merged`. It runs in full
   each time (`holocron_pipelines.merge`).
4. **Generation job:** §5.

### What starts one

| Trigger | Listener |
|---|---|
| A new version of a backing dataset on main | `BackingDatasetUpdatedProcessor`, on Catalog's `DatasetUpdated`: every type it backs (`listBackedBy`, cached) |
| The latest version's merge recipe published (a new type, a schema change) | `RecipeChangedProcessor`, on Forge's `RecipeChanged` |
| By hand | `POST /api/ontology/object-types/:rid/indexation` (write on the type) |

```mermaid
flowchart TB
    updated["Catalog DatasetUpdated<br/>a backing dataset's new version"] --> start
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

A **6-hour indexation** (to drain the queue when nothing else does) isn't built: [roadmap.md](../roadmap.md).

### How a run ends

| Outcome | Pipeline |
|---|---|
| The generation committed | `indexed` (`commitGeneration` → `setIndexed`) |
| A job of its latest run failed | `failed`, with the job's message (`JobFailedProcessor`, on Forge's `JobFailed`) |
| Its build canceled | `failed`, as canceled (`BuildCanceledProcessor`, on Forge's `BuildCanceled`) |

A job of an older run, or of a build no pipeline runs, changes nothing.

## 5. Generations

A generation job's runtime (`holocron-runtime`, `generation-transform.ts`) calls the server with the job's token. Each
call needs write on the object type, and refuses a person's session: only a running job builds an index.

| Step | Route | What happens |
|---|---|---|
| **Open** | `POST …/:rid/generations/open` | The next generation's empty table, `g<live + 1>`, with a column per property, keyed by the primary key, and a Postgres login that may only `INSERT` into it, valid for 6 hours. **One open generation per type: the table existing is the lock, and a second open is a 409.** |
| **Load** | — | DuckDB attaches the index database with that login and runs one `INSERT … SELECT` from the merged dataset's Parquet (signed URLs) |
| **Commit** | `POST …/:rid/generations/commit` `{ source: { datasetRid, sequence } }` | Under the family's lock (`pg_advisory_xact_lock`): the catch-up edits applied (those still queued, made after the drain), lookup indexes built (none yet: they come with link types' indexing), `analyze`, `bookkeeping.index` pointed at it with its job and source, the old table and the login dropped. Readers see the old generation or the new one, never between |
| **Abort** | `POST …/:rid/generations/abort` | The open table and its login dropped, whichever exist. Safe to repeat; the live generation stays live. Works on a type trashed meanwhile |

```mermaid
stateDiagram-v2
    [*] --> Open: open, table g#lt;n+1#gt; created, loader login (6 h)
    Open --> Loading: DuckDB attaches with the login
    Loading --> Live: commit, catch-up edits applied under the lock, old generation dropped
    Loading --> Aborted: load or commit throws, the runtime calls abort
    Open --> Stuck: the runtime dies (agent crash, machine asleep)
    Loading --> Stuck: the runtime dies
    note right of Stuck
        The open table and login stay.
        Every later open is a 409,
        a retried attempt's too.
    end note
    Stuck --> Aborted: abort by hand (not automatic yet)
    Aborted --> [*]
    Live --> [*]
```

The runtime aborts by itself when its load or commit throws: the `catch` around them calls `abort`, then fails the
job.

**Reading what's live:** `getLiveGenerations` gives each type's live generation and the job that built it; `null` for
a type never indexed on the branch.

## 6. Failure cases

| What fails | What's left | What happens |
|---|---|---|
| An action's apply on the index | the action's edits queued (the append commits first), none applied: the apply is one transaction | the action's call fails, but its edits stay queued, and the next indexation takes them in |
| The drain, between committing `edits` and deleting from the queue | the edits in both | appended again next run; the merge drops duplicate RIDs |
| The merge job | no generation opened | the pipeline `failed`; the live generation keeps serving |
| The load or the commit, runtime alive | the runtime aborts the open generation | the pipeline `failed`; the live generation keeps serving |
| **The generation runtime dies** (agent crash, a machine asleep) | **the open generation and its login stay** | the silent-jobs sweep fails the job ([forge.md](forge.md) §4) and the pipeline goes `failed`, but nothing aborts the generation: **every later open is a 409** until it's aborted by hand |
| **A generation job retried** (`jobRetryCount > 0`) | the failed attempt's open generation | **the next attempt's open is a 409**, so it fails too |

## 7. Known gaps

- **Cleaning up after a dead generation job.** An open generation doesn't record which job opened it, so nothing
  can safely abort it once that job is failed: a late `JobFailed` could drop a generation a newer job had just
  opened. The fix: record the opening job (RID and attempt) when a generation opens; on `JobFailed`, abort the open
  generation if it's that job's; and let the same job's next attempt replace its earlier attempt's open generation
  instead of getting a 409. Until then, a dead generation runtime blocks the type's indexation, and generation jobs
  can't be retried.
- **The 6-hour indexation:** not built; see the roadmap for how it should fire.
- **Link types aren't indexed.** The index has a prefix for a join dataset's pairs, but nothing builds it, and no Postgres
  lookup indexes are built for link keys yet.
- **Which edits a generation holds** isn't recorded: only the `edits-<N>.parquet` file name says where its drain ended.
- **No leases on generations:** a loader login expires after 6 hours, but an open table doesn't.
