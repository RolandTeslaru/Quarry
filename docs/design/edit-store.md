# The edit store

_Design, 2026-11-17. **Built so far**, on the `holocron` branch and not yet run: `Ontology.Edit`, `Ontology.Object` (its `PK`), the `holocron` schema with `holocron.edit_queue` and `EditQueueRepository` (append, list). Everything else here is design. Related: the index and its job, [ontology-indexer.md](ontology-indexer.md); the types, [ontology.md](ontology.md); the same shape for messages, [durable-queues.md](durable-queues.md)._

The **edit store** is the part of Holocron that takes the **edits** an action makes, keeps them in order in the **edit queue**, and gets them into every index. An edit is one change to one object. An action's edits are stored first, in one transaction, then applied to each index by the **indexing service**, which remembers per index how far it has got.

It exists because an object has two sources of truth: its row in the backing dataset, which a pipeline owns, and the edits users make through actions. An edit can't be written into the backing dataset: the pipeline's next run would overwrite it. So edits are kept on their own, shown at once by applying them to the indexes, and merged with the backing data by the object type's pipeline.

## 1. The model

```mermaid
sequenceDiagram
    participant C as Caller
    participant A as Action service
    participant H as Holocron
    participant Q as Main database
    participant X as Indexing service
    participant T as Tabular index

    C->>A: run an action, with its parameters
    A->>A: check who may run it, compile its effects into edits
    A->>H: append these edits
    H->>Q: lock the object type, take a sequence, insert the edits
    H->>X: catch up this object type
    X->>Q: lock the object type, read each pointer and the edits after it
    X->>T: apply the edits
    X->>Q: move the tabular pointer
    H-->>A: stored, and applied or not per index
    A-->>C: the outcome
```

### Vocabulary

| Word | Means |
|---|---|
| **edit** | one change to one object: create, modify or delete (`Ontology.Edit`) |
| **object** | named by its object type's RID and its primary key (`Ontology.Object.PK`); it has no RID of its own |
| **edit queue** | `holocron.edit_queue`: every edit, in the order the actions ran |
| **sequence** | an action's place in the queue. Every edit of one action carries the same one |
| **append** | store one action's edits, all or none |
| **pointer** | per object type and index kind: the sequence of the last edit applied to that index |
| **catch up** | apply to an index every edit after its pointer, in order, then move the pointer |
| **sweep** | catch up every index that is behind, on a timer |

### The rules

1. **One action, one sequence, one transaction.** Its edits are stored together or not at all, and nothing ever reads half of them.
2. **One edit per object per action.** An action type's effects are compiled into edits before anything is written: effects on the same object become one edit.
3. **Lock the object type, then take the sequence.** So an object type's edits commit in sequence order (§3).
4. **The stored edit is the truth.** An action has succeeded once its edits are stored. The indexes follow.
5. **Index first, pointer second.** A crash in between leaves the pointer behind, and the same edits are applied again.
6. **Applying an edit is safe to repeat.** A create inserts or replaces the object, a modify sets the properties it names, a delete removes the object. Replayed in order, they give the same result.
7. **A pointer never skips.** If an index can't apply edit 6, it doesn't apply 7.
8. **One pointer per index kind.** A failure in one index leaves its pointer where it was and doesn't touch another's. Only the tabular index exists, so for now that's one.

## 2. The pieces

Both tables are in the main database, in Holocron's own schema, `holocron`. The index servers hold the indexes and nothing else.

### The queue: `holocron.edit_queue` (built)

As in `platform/server/migrations/holocron/001_initial.sql`. One row per object per action:

```sql
-- Each object type's count of the actions that edited it. Taking the next number locks the row until the action's
-- transaction ends: the type's next action waits, its edits commit in order, and a rollback gives the number back.
CREATE TABLE holocron.edit_counter (
    object_type_rid  foundations.rid PRIMARY KEY REFERENCES library.resource (rid) ON DELETE CASCADE,
    last_sequence    bigint NOT NULL CHECK (last_sequence >= 1)   -- the type's edits are numbered 1 to this
);

CREATE TABLE holocron.edit_queue (
    rid              holocron.edit_rid PRIMARY KEY,              -- the edit's own: ri.ontology.main.edit.<uuid>
    sequence         bigint NOT NULL,                            -- its action's place in its object type's queue
    action_type_rid  foundations.rid NOT NULL                    -- what wrote it. No reference: it stays when the action type is gone
                     CHECK (action_type_rid LIKE 'ri.ontology.main.action-type.%'),
    object_type_rid  foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE CASCADE
                     CHECK (object_type_rid LIKE 'ri.ontology.main.object-type.%'),
    primary_key      text NOT NULL CHECK (primary_key <> ''),    -- the object's (Ontology.Object.PK), as text
    kind             text NOT NULL CHECK (kind IN ('create', 'modify', 'delete')),
    properties       jsonb NOT NULL DEFAULT '{}',                -- { <property>: <value> }: null empties one, one left out is untouched
    created_by       identity.user_rid NOT NULL REFERENCES identity.user(rid),   -- who ran the action
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (object_type_rid, sequence, primary_key),            -- one edit per object per action; an object type's edits, in order
    CHECK (kind <> 'delete' OR properties = '{}')               -- a delete names no properties
);
```

Deleting an object type deletes its edits. A user reads the edits of the object types they may read; only the service appends, until who may run an action is decided.

An append takes each of its object types' next number, in RID order, then inserts that type's edits with it:

```sql
insert into holocron.edit_counter as counter (object_type_rid, last_sequence) values (:object_type_rid, 1)
on conflict (object_type_rid) do update set last_sequence = counter.last_sequence + 1
returning last_sequence;
```

Tried on Postgres in a rolled-back transaction: 1, then 2; a third taken and rolled back is handed out again as 3; another object type starts at 1.

### Example: a morning of actions

Two object types, Car and Owner. Car `bmwseries4` comes from Car's backing dataset; the other objects are created by actions. Names stand in for RIDs, and every object type counts its own actions from 1.

| Time | Action type | Who | What it does |
|---|---|---|---|
| 09:00 | Register car | alice | creates Car `golf4` |
| 09:01 | Register owner | bob | creates Owner `o7` |
| 09:02 | Reprice cars | alice | sets `cost` on Cars `bmwseries4` and `golf4`. Needs an object-list parameter, which doesn't exist yet |
| 09:03 | Assign owner | bob | sets Car `golf4`'s `ownerId` to `o7` |
| 09:03 | Reprice cars | carol | rolls back: the server restarts before it commits |
| 09:04 | Rename owner | carol | sets Owner `o7`'s `name` |
| 09:05 | Scrap car | alice | deletes Car `bmwseries4` |
| 09:06 | Register car | bob | creates Car `polo2`, owned by `o7` |

`holocron.edit_queue`, oldest first:

| rid | object_type_rid | sequence | primary_key | kind | properties | action_type_rid | created_by | created_at |
|---|---|---|---|---|---|---|---|---|
| `…edit.01` | Car | 1 | `golf4` | create | `{"model": "Golf IV", "cost": 12000, "ownerId": null}` | Register car | alice | 09:00 |
| `…edit.02` | Owner | 1 | `o7` | create | `{"name": "Jane Doe"}` | Register owner | bob | 09:01 |
| `…edit.03` | Car | 2 | `bmwseries4` | modify | `{"cost": 25000}` | Reprice cars | alice | 09:02 |
| `…edit.04` | Car | 2 | `golf4` | modify | `{"cost": 25000}` | Reprice cars | alice | 09:02 |
| `…edit.05` | Car | 3 | `golf4` | modify | `{"ownerId": "o7"}` | Assign owner | bob | 09:03 |
| `…edit.06` | Owner | 2 | `o7` | modify | `{"name": "Jane Smith"}` | Rename owner | carol | 09:04 |
| `…edit.07` | Car | 4 | `bmwseries4` | delete | `{}` | Scrap car | alice | 09:05 |
| `…edit.08` | Car | 5 | `polo2` | create | `{"model": "Polo II", "cost": 8000, "ownerId": "o7"}` | Register car | bob | 09:06 |

- **One action, one number:** alice's reprice at 09:02 touched two cars, and both rows are Car's 2.
- **No gaps:** carol's rolled-back action left no row, and its increment rolled back with it, so Car's numbers are 1 to 5.
- **Two at once:** had bob's and carol's actions on Car arrived together, the counter row would have made the second wait until the first committed. They'd get 3 and 4 in commit order, never 4 committed before 3.

`holocron.edit_counter`:

| object_type_rid | last_sequence |
|---|---|
| Car | 5 |
| Owner | 2 |

`holocron.index` at 09:06, while Car's catch-up for `polo2` is still running:

| resource_rid | branch | kind | version | table_name | edit_sequence |
|---|---|---|---|---|---|
| Car | main | tabular | 3 | `ot_…_v3` | 4 |
| Owner | main | tabular | 1 | `ot_…_v1` | 2 |

Car's index is one action behind its counter (5 − 4), and Owner's is caught up. The catch-up reads:

```sql
select * from holocron.edit_queue
 where object_type_rid = :car and sequence > 4
 order by sequence, primary_key;          -- edit 08: polo2's create
```

and then moves Car's pointer to 5. Car's table in the tabular index, caught up:

| primary key | model | cost | ownerId |
|---|---|---|---|
| `golf4` | Golf IV | 25000 | `o7` |
| `polo2` | Polo II | 8000 | `o7` |

`bmwseries4` is gone: deleted at Car's 4, although it came from the backing dataset.

### The pointers: `holocron.index` (proposed)

Agreed: the pointers are in the main database, never on an index server, and there is one per index kind, so a failed index keeps its pointer while the other moves. **Not agreed:** whether a pointer is also per object type, as in the table below, or one per index kind for the whole platform (Decisions). The table below is the per-object-type version, which is what today's `bookkeeping.index` already keys by. Not moved yet.

```sql
-- An index's live version and how far it has got with edits. One row per object type (later link type), branch
-- and index kind, from the first time an index of it is committed.
CREATE TABLE holocron.index (
    resource_rid   foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE CASCADE,   -- the object type, or a link type with a join dataset
    branch         text NOT NULL,                                -- 'main' only, for now
    kind           text NOT NULL CHECK (kind IN ('tabular')),   -- the only index kind, for now
    version        integer NOT NULL CHECK (version >= 1),        -- the live version
    table_name     text NOT NULL,                                -- the live version's table on the index server: 'ot_<uuid>_v3'
    inputs         jsonb NOT NULL,                               -- { <dataset rid>: <sequence> }: what it was built from
    job_rid        foundations.rid NOT NULL CHECK (job_rid LIKE 'ri.forge.main.job.%'),   -- the job that built it
    committed_at   timestamptz NOT NULL DEFAULT now(),
    edit_sequence  bigint NOT NULL,                              -- the pointer: every edit up to here is applied to it
    PRIMARY KEY (resource_rid, branch, kind)
);
```

Rows: see the example above.

What changes from `bookkeeping.index`: it's in the main database, and `edit_sequence` is new. When a new version is committed, `edit_sequence` is set to the edit sequence its data includes, and the indexing service catches up from there (§5).

**Not placed yet:** the pipeline's own position, the edit sequence a merged dataset version includes (§5). It belongs with the pipeline's bookkeeping, which isn't designed.

### The edit store (Holocron)

Appends an action's edits (`EditQueueRepository.append`), then asks the indexing service to catch up. Other applications reach it through `HolocronService`, Holocron's facade.

### The indexing service (Holocron)

One operation, **catch up**, for one object type:

1. Open a transaction on the main database and take the object type's lock.
2. For each of its indexes: read the pointer, read the edits after it in order, apply them to the index in a transaction on that index's server, then move the pointer.
3. Commit, which releases the lock.

Three things call it, and it is the same code each time:

- **The request that ran the action**, which waits for it. That is what lets the response say what was applied, and what makes a read after a successful action show the change.
- **The sweep**, every minute, for every index whose pointer is behind the newest edit of its object type.
- **An index build**, before a new version or a batch goes live (§5).

### How an edit is applied to the tabular index

| Kind | Statement on the live version's table |
|---|---|
| `create` | insert the object, or replace it if its primary key is already there |
| `modify` | update the properties the edit names, where the primary key matches. No such object: nothing |
| `delete` | delete where the primary key matches |

## 3. The lock

_Built for appends since 2026-11-18: an append takes its object type's counter row (§2), which is a per-object-type lock and gives the same order as the advisory lock below. What follows still applies to catch-ups, which aren't built._

Two things must never happen:

- **A pointer skips an edit.** A sequence is handed out when a row is inserted, not when its transaction commits. Without a lock, edit 6 can commit before edit 5. A catch-up that runs in between applies 6, moves the pointer to 6, and never sees 5.
- **Two catch-ups run at once on the same index.** They read the same pointer and apply the same edits in an order nobody chose, so an older edit can land on top of a newer one.

Both are solved by one lock per object type, taken by an append before it takes its sequence and by a catch-up before it reads a pointer:

```sql
select pg_advisory_xact_lock(hashtextextended('holocron.edits:' || :object_type_rid, 0));
```

It is a Postgres advisory lock on the main database, held until the transaction ends, so it can't be left behind by a crash or a pooled connection. With it, an object type's edits commit in sequence order: at any moment the committed edits of an object type are everything up to some sequence, with no gap that fills in later.

| Option | Why not |
|---|---|
| `SELECT … FOR UPDATE` on the queue's rows | locks only rows that exist. It does nothing about a row being inserted, which is the case that matters |
| `SELECT … FOR UPDATE` on the pointer row | works for catch-ups, but an append would need a row to lock before any index exists |
| `LOCK TABLE holocron.edit_queue` | one lock for every object type, and it also blocks readers |
| One advisory lock for everything | correct and the simplest. Every action on the platform then waits for every other, and for any catch-up or index build in progress, whatever its object type |
| **An advisory lock per object type** | **chosen (to confirm): the same simplicity, and only actions on the same object type wait for each other** |

Why per object type is enough: each pointer reads only its own object type's edits, so order only has to hold within one object type. Sequences still come from one platform-wide sequence, so any two edits can be compared.

Known limits, not solved here:

- **A waiting action holds a database connection.** The server's pool has 20. A burst of actions on one object type could use them all while they queue for the lock.
- **An action on several object types** takes each lock in RID order, so two such actions can't deadlock. Today an action type has one object type, so one lock.
- **Two hashes can collide.** Two object types then share a lock, which only costs waiting.

## 4. When things go wrong

| Failure | State | What repairs it |
|---|---|---|
| The server dies before the append commits | nothing stored | the request failed. Nothing to repair |
| The server dies after the append, before the catch-up | edits stored, pointers behind | the next action on that object type, or the sweep |
| An index server refuses or can't be reached | that index's pointer stays | the response says stored, not applied there. The sweep retries |
| The server dies after the index write, before the pointer moves | the pointer is behind what the index holds | the edits are applied again. Rule 6 makes that harmless |
| One index applies, the other fails | the two pointers differ | each catches up from its own |
| An edit an index can never apply | its pointer is stuck (rule 7) | not solved here: it needs a person. The pointer and the newest sequence show it |

## 5. With the object type's pipeline

The pipeline (changelog, merge, index dataset, indexes) is the other reader of the queue. Its own design isn't written yet. What it needs from the edit store:

- **Reading.** The merge job reads an object type's edits up to a sequence it picks, and records that sequence with the merged dataset's version. This is the pipeline's own pointer.
- **After a batch is applied to an index.** A batch includes edits only up to the merge's sequence, while the index may already hold later ones. The indexing service re-applies the edits after that sequence, under the same lock, before the batch counts as live.
- **A new version, on a schema change.** The same: built from a merged dataset, then caught up from its sequence, then swapped in.
- **Draining.** Edits at or before every reader's pointer can be deleted, once the merged dataset keeps which values are edits. Until then the queue only grows.

## 6. Build order

1. `holocron.index` in the main database: the bookkeeping moves off the index server, with `edit_sequence`.
2. The indexing service's catch-up for the tabular index, with the lock. Tests: edits applied in order, a pointer that doesn't skip, a second catch-up that finds nothing to do, an edit applied twice.
3. ~~The lock in `EditQueueRepository.append`.~~ Built: the counter row per object type.
4. ~~Compiling an action type's effects into edits, and the endpoint that runs an action.~~ Built: `Ontology.Action.compile`, `KineticService.executeAction`, `POST /api/ontology/action-types/:rid/execute`. Edits are stored, not applied.
5. The sweep, in the system worker.

## Decisions

Settled:

| Decision | Choice |
|---|---|
| Name | **edit queue** for the table, **edit store** for the service |
| Where | Holocron's own schema, `holocron`, in the main database |
| A row | one per object per action. Effects on the same object are compiled into one edit |
| An object's identity | its object type's RID and its primary key. No object RID is assigned |
| Sequence | one per action per object type, shared by the action's edits of that type, counted by `holocron.edit_counter`. No gaps |
| Pointers | in the main database, never on an index server, one per index kind. Whether also per object type is open |
| Index kinds | the tabular index only. No graph index: links are followed by key lookups, and graph analytics run as transforms |
| Records kept | the queue only. No action log, edit history, metrics or run history yet |

Open, with a recommendation:

| Question | Options | Recommended |
|---|---|---|
| Who compiles effects into edits | Holocron, as you designed it: `HolocronService.runAction` gets the action type, reads its effects and appends the edits; or Kinetics, which hands Holocron finished edits | not agreed. Built the second way (`KineticService`, `Ontology.Action.compile`, `HolocronService.appendEdits`) without your agreement |
| The fast pointer's scope (§2) | one per index kind for the whole platform; or one per object type and index kind | per object type: a stuck edit stops only its own type, and the pipeline's position is per type anyway |
| The catch-up's lock (§3) | one for everything, or one per object type | follows the pointer's scope. Appends already lock per object type, through the counter |
| How the request learns the outcome | wait for the catch-up it started; or return once stored and let an event or the sweep apply | wait for it |
| An object type with no live index | store the edits for the first build to pick up; or refuse the action | refuse: Holocron can then check the object exists |
| Who may run an action | which rank on the action type and its object type | built for now: read on both. Only the service appends to the queue |
| Changing an object type's primary key | allow and drop its edits, as Foundry does; or refuse while it has edits | drop, after asking |
