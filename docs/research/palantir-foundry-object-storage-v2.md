# Palantir Foundry Object Storage V2 — Research Notes

_Research, 2026-11-13. From Palantir's public Foundry documentation (sources at the end), read page by page. Facts are
the docs'; anything Palantir doesn't document is marked **inferred** or **not documented**. Companion to
[palantir-foundry-ontology.md](palantir-foundry-ontology.md); Quarry's own design is [../design/ontology-indexer.md](../design/ontology-indexer.md)._

Object Storage V2 (OSv2) is the backend that turns Foundry datasets into ontology objects you can search, filter,
aggregate, follow links between and edit. It replaced Object Storage V1, "Phonograph", which is retired: its page says it
"will be unavailable after June 30, 2026", and migrating to OSv2 is mandatory.

---

## 1. The components

OSv2 splits what Phonograph did in one service across several, each owning one concern:

| Component | Owns | Does |
|---|---|---|
| **Ontology Metadata Service (OMS)** | the definitions: object types, link types, action types | "defines the set of ontological entities that exist"; blocks breaking schema changes |
| **Object Data Funnel ("Funnel")** | the write path, and the datasets it creates along it | "orchestrating data writes into the Ontology": reads datasets, restricted views, streams and Action edits, indexes them into object databases, keeps them current |
| **Object databases** | the indexed objects | store "the indexed object data in the Ontology"; serve queries; apply edits to the live index |
| **Object Set Service (OSS)** | the read path, and saved object sets | "serving reads from the Ontology": search, filter, aggregate, load, search around |
| **Actions service** | edits as user operations | "applying user edits to object databases", with validation, permissions and an action log |
| **Functions on Objects** | code over objects | logic run in operational contexts (not detailed on these pages) |

Separating indexing from querying is what Palantir credits for OSv2 scaling out horizontally: "on the order of tens of
billions of objects for a single object type".

How they connect — writes come in through Funnel, reads go out through OSS, and the object databases sit between:

```mermaid
flowchart LR
    subgraph sources["Datasources (the user's)"]
        ds[("Datasets and<br/>restricted views")]
        st[("Streams")]
    end

    oms["Ontology Metadata Service<br/>types, properties, datasources"]
    act["Actions service<br/>validate, permissions, action log"]
    q[["Edits queue<br/>offset-tracked"]]
    fun["Object Data Funnel<br/>batch and streaming pipelines"]
    odb[("Object databases<br/>indexed objects on search nodes")]
    oss["Object Set Service<br/>search, filter, aggregate, search around"]
    apps["Apps, OSDK, Functions"]
    mat[("Materializations<br/>datasets with edits applied")]

    oms -. definitions .-> fun
    oms -. definitions .-> oss
    ds --> fun
    st --> fun
    apps -- apply an Action --> act
    act -- edits --> q
    q --> fun
    q -- applied immediately --> odb
    fun -- index --> odb
    fun -- persisted state --> mat
    oss -- queries --> odb
    apps -- reads --> oss
```

---

## 2. What exists materially

Everything in OSv2 is either a **Foundry dataset**, a **queue**, **files on search nodes**, or **metadata**:

| Thing | Kind | Owner | Holds | Visible to users |
|---|---|---|---|---|
| Backing datasource | dataset, restricted view, or stream | the user's pipeline | the source rows | yes |
| **Changelog dataset** | dataset, APPEND transactions only | Funnel | per run, only the rows that changed since the last one — a new row per changed object, same primary key | no |
| **Merged changes dataset** | dataset | Funnel | changelog rows joined with recent Action edits by primary key | no |
| **Index dataset** | dataset of index files | Funnel | the merged rows converted to the object database's format | no |
| **Search nodes' disks** | local disks of the object database's nodes | object databases | the index files, downloaded ("hydrated") so they can be queried | no |
| **Edits queue** | a Funnel-managed queue "that has offset tracking" | Funnel | Action edits on their way into the index and into persistent storage | no |
| **Materialization** | dataset or restricted view | Funnel | the latest state of each object: datasource data plus edits | yes, optional |
| Object type definitions | metadata | OMS | types, properties, datasources, conflict strategies, indexing settings | yes (Ontology Manager) |
| Saved object sets | metadata | OSS | static sets (a list of primary keys) or dynamic ones (saved filters); temporary sets expire within 24 hours | yes |

So Funnel's pipeline is a chain of **Funnel-owned Foundry datasets** — the same storage everything else in Foundry
uses — ending in index files that the object databases load onto their own disks.

**Not documented:** what engine the object databases run on. "Search nodes", "index files" and "hydration" suggest a
search-engine design (Lucene-style segment files copied to nodes) — **inferred**, not stated.

---

## 3. A batch pipeline, stage by stage

Each object type gets a Funnel pipeline. For dataset-backed types it's a **batch pipeline**, in four stages:

| Stage | Reads | Writes | What happens |
|---|---|---|---|
| **1. Changelog** | the datasource's new transactions | an APPEND transaction to the changelog dataset | Funnel "automatically computes the data difference": only changed rows. Changing 10 of 100 rows writes "only the 10 modified rows" |
| **2. Merge changes** | the changelog dataset, plus recent Action edits | the merged changes dataset | changelog rows and edits "are joined by the object type's primary key" |
| **3. Indexing** | the merged changes dataset | the index dataset | one indexing job per object database turns "all of the rows in the merged changes dataset" into index files |
| **4. Hydration** | the index dataset | the search nodes' disks | the object databases download the files; the type is then queryable |

The order things run in, from a new transaction on a backing dataset to queryable objects:

```mermaid
flowchart TD
    tx(["A new transaction on a backing dataset<br/>or every 6 hours if there were edits"])
    big{"More than 80 percent of rows changed,<br/>or a schema change that needs it?"}
    full["Full reindex, or a replacement pipeline<br/>built in the background"]
    cl["1. Changelog<br/>compute the row-level difference"]
    cld[("Changelog dataset<br/>APPEND, changed rows only")]
    ed[["Recent Action edits"]]
    mg["2. Merge changes<br/>join on the primary key"]
    mgd[("Merged changes dataset")]
    ix["3. Indexing<br/>one job per object database"]
    ixd[("Index dataset<br/>index files")]
    hy["4. Hydration<br/>search nodes download the files"]
    done(["Queryable<br/>green tick in Ontology Manager"])

    tx --> big
    big -- yes --> full
    big -- no --> cl
    full -- every row, not only the changed ones --> cl
    cl --> cld --> mg
    ed --> mg
    mg --> mgd --> ix --> ixd --> hy --> done
```

**Incremental by default:** "OSv2 indexes all pipelines incrementally by default". The incrementality comes from stage 1:
later stages only see what changed.

**Ordering and duplicates:**
- Across transactions, "most recent transaction wins": the row from the newest transaction is kept for a primary key.
- Within one transaction, primary keys must be unique: "if a single transaction contains duplicate primary keys,
  indexing will fail". Palantir recommends an incremental window transform upstream that keeps the latest row per key.
- Deletions aren't inferred: a column named `is_deleted` is "not treated as a deletion column by default"; it's honoured
  only when declared in legacy OSv1 changelog metadata.

**Not documented:** how the changelog is computed for SNAPSHOT, UPDATE or DELETE transactions — how Funnel diffs a new
snapshot against the previous one, and how removed rows become deletions.

### Live and replacement pipelines

| Pipeline | When | How |
|---|---|---|
| **Live** | always, for a production object type | runs whenever a datasource updates, and every 6 hours if user edits were detected |
| **Replacement** | when the schema changes in a way that requires it — "adding a new property type", "changing an existing property type", "replacing the input datasource" — or "for performance reasons based on various heuristics" | built in the background while the live pipeline keeps serving; when it "successfully runs for the first time" it takes over and the old one is discarded |

A **full reindex** (batch, not incremental) also happens when more than a share of rows changes in one transaction:
**80%** by default. Users can trigger one from the "…" menu in Ontology Manager.

```mermaid
sequenceDiagram
    participant OMS as Ontology Metadata Service
    participant Live as Live pipeline
    participant Rep as Replacement pipeline
    participant OSS as Object Set Service

    OMS->>Rep: schema change that needs a replacement
    loop until the replacement first succeeds
        Live->>Live: keeps indexing new data as usual
        OSS->>Live: reads served from the live index
        Rep->>Rep: full build in the background
    end
    Rep-->>OSS: first successful run, becomes the live pipeline
    Note over Live: the old pipeline is discarded
```

### Status and failures

- Indexing is done when Ontology Manager's pipeline graph shows a green tick on the Object Storage v2 node; failures show
  in **Datasources → Indexing Metadata** (`PIPELINE_FAILED`).
- A transient failure retries "after approximately five minutes"; a terminal one retries "only when new data is available".
- Batch-backed types fail indexing on data that breaks the restrictions in §7.

---

## 4. Streaming pipelines

For stream-backed object types:

- **Latency:** "on the order of seconds or minutes".
- **Records** carry every property of an object, keyed by primary key; each record replaces the object's properties.
- **Ordering:** "most recent update wins", in the order records are written. Out-of-order sources give wrong data, so streams
  should be "partitioned by primary key and ordered by event timestamp".
- **Deletes:** set as metadata on the input record.
- **Consistency:** exactly-once by default; at-least-once lowers latency but may deliver duplicates.
- **Limits:** records up to 1 MB; at most 250 properties.
- **Not supported:** user edits, multi-datasource object types, monitors and pipeline metrics.
- **Invalid records** are dropped rather than failing the pipeline.
- Changing a stream's configuration restarts its job.

There are also **direct datasources** for low-latency writes; not covered by the pages read.

---

## 5. Edits

### The write path

1. An **Action** loads the objects it needs, validates, and generates edits.
2. The Actions service sends the instruction to Funnel's **queue**, which tracks offsets.
3. The edit is "immediately applied to the index in the object databases" — a read after an edit "is guaranteed to contain
   the user edits".
4. It's "periodically flushed into a persistent store in the form of Foundry datasets owned and managed by Funnel": the
   merged dataset rebuilds on each new datasource transaction, or every 6 hours if there were edits and no new data.

Object database indexes are ephemeral; the persistent edits are what make edits survive a reindex.

```mermaid
sequenceDiagram
    actor User
    participant Act as Actions service
    participant OSS as Object Set Service
    participant Q as Funnel edits queue
    participant ODB as Object databases
    participant Fun as Funnel
    participant DS as Funnel-owned datasets

    User->>Act: apply an Action
    Act->>OSS: load the objects it uses
    Act->>Act: validate and generate edits
    Act->>Q: edit instructions, offset-tracked
    Q->>ODB: applied to the live index immediately
    Act-->>User: done, a read now includes the edit
    Note over Fun,DS: later, on the next datasource transaction<br/>or every 6 hours if there were edits
    Fun->>Q: read edits since the last offset
    Fun->>DS: persist them in the merged dataset
    Fun->>DS: refresh materializations, if any
```

### Guarantees

- OSv2 checks versions only for objects "directly used to generate edits". It "does not guarantee that objects read outside
  of edit generation have not changed" — weaker than OSv1, which threw `StaleObject` on any change to a loaded object.
- Up to 10,000 objects can be edited in one Action (more on request).
- In OSv2, edits only go through Actions; OSv1's direct edit APIs are gone.

### Conflicts between edits and new datasource data

Configured per datasource:

| Strategy | Rule |
|---|---|
| **Apply user edits** (default) | an edited property keeps the user's value regardless of later datasource updates; unedited properties still follow the datasource |
| **Apply most recent value** | an edit applies only if newer than the datasource row's timestamp (a UTC timestamp property, not a date) |

Edit-only properties (no backing column) always take the edit.

### Deletions and undo

- "Deletions are not considered an edit": a deleted object stays hidden whatever the datasource says; recreating it doesn't
  bring old edits back.
- "There is no mechanism to directly undo a single user edit." The only reset is the **Delete edits** schema migration,
  which drops all edits on the type.
- Edit history is opt-in ("Track user edit history").

---

## 6. Materializations

The way edits get back into pipelines: a dataset (or restricted view) with "the latest state of each object by combining
data from both input datasources and user edits".

- Optional in OSv2 (OSv1's required "writeback datasets"); several per type are allowed, each a subset of properties.
- Columns are named after property API names; internal columns such as `__is_deleted` and `__patch_offset` may change
  without warning.
- **Automatic** mode propagates edits within a few minutes (more compute); **periodic** mode rebuilds when inputs change or
  every 6 hours.
- Only the latest snapshot is guaranteed; history needs a downstream transform.
- Can't be built manually, nor created or edited on a branch.

---

## 7. Restrictions and limits

| Area | Rule |
|---|---|
| Primary key types | not geopoint, geoshape, array, time series, or real numbers (decimal, double, float) |
| Primary key uniqueness | unique within a transaction (batch); newest transaction wins across transactions; Iceberg: unique across the table |
| Values | no `NaN` or ±infinity; no empty strings (OSv1 turned them into null); geopoints as `"lat, long"`; no nested arrays or null array elements |
| Type changes | must be strictly compatible ("A property could not be cast to the new type") |
| Sizes | strings up to 12 MB; arrays up to 100,000 elements (batch-backed types) |
| Properties per type | up to 2,000 (250 for stream-backed) |
| Batch vs stream | violations fail a batch indexing job; invalid stream records are dropped |

---

## 8. Reads: the Object Set Service

OSS picks one of three execution tiers per query, automatically, by size and available compute:

| Tier | For |
|---|---|
| **Pushdown to the storage layer** | simple queries answered by the indexes — "the fastest execution path" |
| **In memory** | more complex operations, up to a capacity |
| **Spark** | queries past that capacity |

Thresholds stated in the docs:

| Limit | Value |
|---|---|
| Switch from in-memory to Spark for search-arounds and derived properties | 100,000 objects |
| More than 25 pages loaded from OSv2 in a loading step | falls back to Spark |
| Largest search-around result (the leaf set) | 10,000,000 objects |
| OSDK `.all()` / `.allAsync()` | 100,000 objects (larger reads use `getAllObjects`) |
| Total objects loaded in one query | 30,000,000 |

The OSv2 overview page also states a default search-around limit of 100,000; the two pages may mean different limits.

- Pagination: a short page doesn't mean the end; read until the page token is empty.
- OSS estimates sizes first and may fail early when the estimate exceeds twice a limit.
- Filters on derived properties can't use indexes.
- OSS has no query-string search (OSv1 had).

---

## 9. Multi-datasource object types

An object type can be backed by several datasources, **column-wise** only:

- Each property comes from exactly one datasource; the **primary key must exist in every one**, and rows are joined on it.
- A datasource missing a key shows its properties as null for that object.
- Permissions per datasource: without Viewer on one, its properties read as null — column-level security without a second
  type.
- Up to 70 datasources per type; datasets or restricted views only, not streams.
- **Row-wise** (union) multi-datasource types aren't available; unions belong in pipelines.

---

## 10. OSv1 → OSv2

| | OSv1 (Phonograph) | OSv2 |
|---|---|---|
| Architecture | one service: indexing, storage, queries, edits | Funnel, object databases, OSS, Actions, OMS |
| Indexing | incremental only for APPEND/UPDATE; a SNAPSHOT reindexes everything | incremental by default via computed changelogs; full reindex past 80% changed or on schema change |
| Edits | direct edit APIs; writeback dataset required | Actions only; materializations optional |
| Edit consistency | `StaleObject` on any change to a loaded object | only objects used to generate edits are checked |
| Datasources per type | one | up to 70, column-wise |
| Scale | lower | tens of billions of objects per type; Spark fallback for large queries |
| Query API | large, low-level, query strings | OSS, smaller and higher-level |

**Migration** (mandatory): choose Object Storage v2 under **Datasources → Indexing Metadata**; edits are disabled through
the migration and a soak period (up to 14 days) during which OSv1 stays in sync and queries go to OSv2; after the soak there
is no rollback. Edit history isn't kept by default; writeback datasets become materializations or go static. A definition
change that needs a replacement pipeline aborts a migration in progress.

---

## 11. What the docs don't say

- The object databases' engine, index file format, sharding and replication.
- How the changelog is computed for snapshots, updates and deletes.
- How hydration works: whole files or deltas, and how readers switch to new files.
- The wire protocols between Funnel, the object databases and OSS.

---

## 12. Against Quarry's design

| OSv2 | Quarry ([ontology-indexer.md](../design/ontology-indexer.md)) |
|---|---|
| OMS | the Ontology service's definitions (`ontology.*`) |
| Funnel pipeline | an index build: a Forge job on the Holocron runtime, started by the commit event |
| Changelog → merge → indexing → hydration | today: a full rebuild per build; later: in-place upserts and deletes from Catalog's file changes, a row hash for snapshots |
| Live / replacement pipeline | the live version table / the version being built beside it, swapped through `bookkeeping.index` |
| Funnel-owned datasets | no intermediate datasets: the job loads straight into Postgres |
| Object databases (search nodes) | Holocron's tabular store (Postgres); a graph store later |
| Edits queue + persisted edits | not built; edits would need durable storage outside the disposable index server |
| OSS tiers | not built: Postgres for pushdown first |

---

## Sources

- [Object Storage V2 overview (architecture)](https://www.palantir.com/docs/foundry/object-backend/overview/)
- [Indexing overview](https://www.palantir.com/docs/foundry/object-indexing/overview)
- [Funnel batch pipelines](https://www.palantir.com/docs/foundry/object-indexing/funnel-batch-pipelines)
- [Funnel streaming pipelines](https://www.palantir.com/docs/foundry/object-indexing/funnel-streaming-pipelines)
- [Indexing FAQ](https://www.palantir.com/docs/foundry/object-indexing/faq)
- [Data restrictions](https://www.palantir.com/docs/foundry/object-indexing/data-restrictions/)
- [Object Set Service limitations](https://www.palantir.com/docs/foundry/ontologies/oss-limitations)
- [How user edits are applied](https://www.palantir.com/docs/foundry/object-edits/how-edits-applied)
- [Materializations](https://www.palantir.com/docs/foundry/object-edits/materializations)
- [Multi-datasource object types](https://www.palantir.com/docs/foundry/object-permissioning/multi-datasource-objects/)
- [Migrate from OSv1 to OSv2](https://www.palantir.com/docs/foundry/object-backend/osv1-osv2-migration)
- [Breaking changes between OSv1 and OSv2](https://www.palantir.com/docs/foundry/object-backend/object-storage-v2-breaking-changes)
- [Object Storage V1 (Phonograph)](https://palantir.com/docs/foundry/object-databases/object-storage-v1/)
