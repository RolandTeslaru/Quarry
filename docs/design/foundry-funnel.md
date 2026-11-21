# Foundry's object storage, as pictures

_2026-11-20. How Foundry's Object Storage V2 gets data and user edits into its object databases, drawn from the research
in [edit-store.md](edit-store.md) §5. Each claim is marked: **[docs]** a Palantir page says it, **[summary]** came from a
summary of a page's later part, **[inferred]** is our reading, stated nowhere. Holocron's own design: [kinetics.md](kinetics.md),
[edit-store.md](edit-store.md)._

The running example: an object type **Flight**, backed by a dataset `flights`, and an action **Delay Flight** that sets a
flight's `status` to `DELAYED`.

## 1. The whole system

Two ways into the object databases: the **batch pipeline** from the datasource, built by Foundry jobs, and **user edits**
from actions, through Funnel's queue.

```mermaid
flowchart LR
    flights[("flights<br/>the datasource")]
    action["Delay Flight<br/>an action"]

    subgraph funnel["Funnel"]
        queue[["user edits queue<br/>with offset tracking"]]

        subgraph batch["Flight's batch pipeline, four build jobs"]
            changelog["1. Changelog"]
            changelogDs[("flights changelog<br/>APPEND, the differences")]
            merge["2. Merge changes"]
            merged[("merged dataset<br/>joined by primary key")]
            indexing["3. Indexing"]
            indexFiles[("index files")]
            hydration["4. Hydration"]
        end
    end

    objectDb[("object databases<br/>search nodes")]
    reader["a read<br/>Object Set Service"]

    flights --> changelog --> changelogDs --> merge
    action -->|"its edits"| queue
    queue -->|"applied at once"| objectDb
    queue -->|"periodically flushed"| merge
    merge --> merged --> indexing --> indexFiles --> hydration --> objectDb
    objectDb --> reader
```

| Piece | What it is | Sure? |
|---|---|---|
| Changelog | reads only the datasource, writes the data difference of each transaction, appended | [docs], reads-only-the-datasource [inferred] |
| Merge changes | joins every changelog and the recent user edits by primary key into the merged dataset | [docs] |
| Indexing | turns every row of the merged dataset into index files, one job per object database | [docs] |
| Hydration | loads the index files onto the object databases' search nodes: queryable after this | [docs] |
| User edits queue | "a Funnel-managed queue that has offset tracking" | [docs] |
| Applied at once | an edit is in the object databases right after the action, so a read sees it | [docs] |
| Flushed into the merge | edits are "periodically flushed into a persistent store", the merged dataset | [docs] |
| The merge drains the queue | the build that merges edits also empties them from the queue | [summary] |
| Every 6 hours | the merge runs when edits are waiting even if no datasource changed | [summary] |

All of Funnel's datasets are Funnel's own: users can't open them **[docs]**.

## 2. One action, start to finish

Delay Flight on flight `LH123`, at 10:00. The edit is visible at once, and the merged dataset takes it in later.

```mermaid
sequenceDiagram
    participant U as User
    participant A as Actions
    participant Q as Funnel queue
    participant D as Object databases
    participant M as Merge changes
    participant MD as Merged dataset

    U->>A: Delay Flight on LH123
    A->>Q: edit at offset 7 - LH123 status DELAYED
    Q->>D: apply edit 7 to the live index
    D-->>A: applied
    A-->>U: done, a read now shows DELAYED
    Note over Q,MD: Later, the next batch run
    M->>Q: read the edits up to offset 7
    M->>MD: write flights joined with the edits up to 7
    Note over M,Q: the queue is flushed up to 7 [summary]
```

## 3. A rebuild while actions run [inferred]

What offsets would do when the batch pipeline builds a new index while users keep acting. The docs say the queue
tracks offsets, but not how a new index picks up the edits made during its build. This is our reading.

```mermaid
sequenceDiagram
    participant A as Actions
    participant Q as Funnel queue
    participant L as Live index (offset 6)
    participant M as Merge changes
    participant N as New index

    M->>Q: read the edits up to offset 6
    M->>N: build from the merged dataset, which holds edits up to 6
    A->>Q: edit 7 - LH123 DELAYED
    Q->>L: apply edit 7 - the live index moves to offset 7
    Note over N: built from data up to offset 6 - it lacks edit 7
    N->>Q: read the edits after its own offset, 6
    Q->>N: edit 7 - the new index moves to offset 7
    N->>L: take over as the live index
```

The new index isn't patched by a special replay: it's one more reader of the queue, starting at the offset its merged
data holds. The live index reads the same queue the same way.

## 4. A schema change: live and replacement pipelines [summary]

Adding a property to Flight, or changing its type, builds a **replacement pipeline** next to the live one. The live one
keeps serving until the replacement's first run succeeds, then the replacement takes over and the old one is discarded.
What happens to the edits made while the replacement builds isn't described.

```mermaid
flowchart TB
    subgraph live["Live pipeline - Flight v1"]
        liveRun["changelog, merge, indexing, hydration"]
        liveDb[("v1 index, serving reads")]
        liveRun --> liveDb
    end

    subgraph replacement["Replacement pipeline - Flight v2, after the schema change"]
        repRun["changelog, merge, indexing, hydration"]
        repDb[("v2 index, building")]
        repRun --> repDb
    end

    repDb -->|"first successful run - takes over"| serving(["Flight's reads"])
    liveDb -.->|"until then"| serving
```

## 5. Datasource against edit

When `flights` later says something different from an edit, a per-datasource strategy decides **[summary]**:

| Strategy | LH123's `status` after `flights` says `ON_TIME` |
|---|---|
| **Apply user edits** (default) | stays `DELAYED`: an edited property keeps the edit. The other properties follow `flights` |
| **Apply most recent value** | `ON_TIME` if `flights`' timestamp for LH123 is newer than the edit, else `DELAYED`. Needs a UTC timestamp property |

A user's delete hides the object for good: a new row with key `LH123` in `flights` doesn't bring the old edits back
**[summary]**.

## 6. Next to Holocron

| | Foundry | Holocron today |
|---|---|---|
| Where edits wait | a queue with offset tracking | `holocron.edit_queue`, sequence numbers per object type |
| Into the index at once | yes **[docs]** | no: only through the next indexation |
| Leaving the queue | flushed by the merge **[summary]** | deleted by `drainEditQueue` before the merge |
| Merge | the changelogs and the recent edits into the merged dataset **[docs]** | the whole backing dataset and every edit ever, in Python, every run |
| Index build | indexing job, then hydration | the index job copies `v<N>/merged` into a new table version |
| Edits made during a build | not described; offsets suggest the new index reads the queue after its own offset **[inferred]** | lost from the new version until the next run |
| Schema change | replacement pipeline beside the live one **[summary]** | the same: `v<N+1>` beside `v<N>` |

Sources: [Funnel batch pipelines](https://palantir.com/docs/foundry/object-indexing/funnel-batch-pipelines/),
[How user edits are applied](https://www.palantir.com/docs/foundry/object-edits/how-edits-applied/),
[Object indexing overview](https://palantir.com/docs/foundry/object-indexing/overview/).
