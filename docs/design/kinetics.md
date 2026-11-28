# Kinetics: running actions

_State as built, 2026-11-20, on master. Kinetics runs action types: it turns a run's values into edits and hands them to
Holocron's edit queue. What happens to the edits after that is Holocron's: [edit-store.md](edit-store.md) (design) and
the pipeline in `applications/ontology/holocron-pipelines`. The types themselves: [ontology.md](ontology.md)._

## 1. In one example

The ontology has one object type, **Intermediary** (primary key `nodeId`, a `long`; properties `name`, `status`,
`address` and seven more), backed by the Panama Papers intermediaries and indexed: `objects.ot_01a1f58f…_v1`, 26,768
rows.

An action type **Deactivate Intermediary**, with one parameter and one effect:

| Parameter | Type | Required |
|---|---|---|
| `intermediary` | `objectRef` → Intermediary | yes |

| Effect | Object | Mappings |
|---|---|---|
| `modify` Intermediary | the one `intermediary` picks | `status` ← static `"INACTIVE"` |

Running it on intermediary `11000001`:

```http
POST /api/ontology/action-types/ri.ontology.main.action-type.…/execute
Authorization: Bearer <your session's access token>

{ "parameters": { "intermediary": "11000001" } }
```

The response is the edits it stored:

```json
{
  "edits": [{
    "rid":           "ri.ontology.main.edit.…",
    "sequence":      1,
    "actionTypeRid": "ri.ontology.main.action-type.…",
    "objectTypeRid": "ri.ontology.main.object-type.01a1f58f-2b0e-75ae-a64a-99b2151ce07f",
    "primaryKey":    "11000001",
    "kind":          "modify",
    "properties":    { "status": "INACTIVE" },
    "createdBy":     "ri.identity.main.user.…",
    "createdAt":     "2026-11-20T09:14:02.511Z"
  }]
}
```

After the call:

| Where | What changed |
|---|---|
| `holocron.edit_queue` | one row: the edit above |
| `holocron.edit_counter` | Intermediary's `last_sequence`: 0 → 1 |
| `objects.ot_01a1f58f…_v1` | **nothing**: row `11000001` still says `ACTIVE` |

The edit reaches the object database only through Intermediary's next indexation (§5), and nothing runs one when an
action does.

## 2. What you need to run an action

1. **An object type with a pipeline.** Create it in Ontology Studio. Creating it makes its pipeline, and the first
   indexation runs on its own once the pipeline's check run publishes the merge recipe (about 20 s).
2. **An action type.** Ontology Studio → New → Action type opens the wizard (`ActionTypeWizard`): the object type and
   the kind (create, change or delete), a mapping per property, the name, and where it's saved. The wizard builds
   **one** effect; more need the API (`POST /api/ontology/action-types`).
3. **Read** on the action type and on every object type its effects write. That's all Kinetics asks for now: no write,
   no submission criteria.
4. **A way to call it.** Nothing in the frontend calls `/execute` yet. From code:
   `Ontology.API.Kinetic.executeAction(api, actionTypeRid, { parameters })`. From a terminal: `curl` with the
   `Authorization: Bearer …` header copied from any `/api` request in the browser's network tab.

## 3. An action type

An action type (`Ontology.ActionType`, folder `libraries/shared/domain/Ontology/ActionType/`) is a form and what
submitting it writes:

- **Parameters** (`Parameter.ts`): the form's inputs, in order. A property's type, or `objectRef`: one object of a given
  object type, whose value is its primary key.
- **Effects** (`Effect.ts`): what a submission writes, in order, at most one `create`. Each names the object type it
  writes.

| Effect | Writes | Object picked by | Mappings |
|---|---|---|---|
| `create` | a new object | none | must give the primary key |
| `modify` | the picked object: only the properties it maps | `objectParameter`, required | can't change the primary key |
| `create-or-modify` | the picked object, or a new one when the parameter is left empty | `objectParameter`, optional | |
| `delete` | removes the picked object | `objectParameter`, required | none |

- **Mappings** (`Mapping.ts`): where a property's value comes from.

| Mapping | Value | Allowed in |
|---|---|---|
| `parameter` | a parameter's value, of the property's type | any property |
| `static` | a fixed value | any property |
| `current-user` | the runner's user RID | string properties |
| `current-time` | the run's time, ISO | timestamp properties |
| `generated` | a new UUIDv7 | a string primary key |

Saving one (`ActionTypeService.create`, `action-type.service.ts:27`) checks it against the object types it writes
(`Validation.ActionType`, `Validation.ts:215`): each object type's properties healthy against its backing dataset, at
most one create, each object parameter an `objectRef` to the object type its effect writes, each mapping's type, and
the primary key. It's stored in `ontology.action_type`, with a row per object type it writes in
`ontology.action_type_object_type`.

## 4. The code, step by step

All in `applications/ontology/microservice/src/services/` unless named.

```mermaid
sequenceDiagram
    participant C as Caller
    participant K as KineticController
    participant S as KineticService
    participant A as ActionTypeService
    participant O as ObjectTypeService
    participant H as HolocronService
    participant Q as EditQueueRepository
    participant DB as Main database

    C->>K: POST /api/ontology/action-types/(rid)/execute with its parameters
    K->>S: executeAction(principal, rid, body)
    S->>A: get(principal, rid)
    A-->>S: the action type and the object types it writes (404 if unreadable)
    S->>O: getMany(principal, objectTypeRids, requireAll)
    O-->>S: the object types (404 if one is unreadable)
    S->>S: Validation.Action.validate (400 naming every problem)
    S->>S: generateEditDrafts - getEdit per effect, merge per object (400)
    S->>H: appendEdits(drafts)
    H->>Q: append(HOLOCRON, drafts)
    Q->>DB: BEGIN
    loop each object type, in RID order
        Q->>DB: takeSequence - bump edit_counter, its row stays locked
        Q->>DB: insert the type's edits with that sequence
    end
    Q->>DB: COMMIT
    Q-->>H: the edits, with sequence and createdAt
    H-->>S: the edits
    S-->>K: the edits
    K-->>C: 201 with the edits
    Note over H,DB: Nothing indexes them now. They wait for the type's next indexation (section 5)
```

1. **`KineticController.executeAction`** (`kinetic/controllers/http.controller.ts:22`):
   `POST /api/ontology/action-types/:rid/execute`, the body parsed as `Ontology.API.Kinetic.ExecuteAction.Request`:
   `{ parameters: { <parameter>: <value> } }`.
2. **`KineticService.executeAction`** (`kinetic/kinetic.service.ts:46`):
   1. `actionTypes.get`: the action type and the object types its effects write. 404 if the runner can't read it.
   2. `objectTypes.getMany(…, { requireAll: true })`: those object types. 404 if one can't be read.
   3. `Validation.Action.validate` (`Validation.ts:407`): every value against its parameter. A parameter it doesn't
      have, a required one missing, a value of the wrong type, or an empty `objectRef`: one 400 naming them all.
   4. `generateEditDrafts` (`:71`): the effects, in order, into **one edit per object**.
      - `getEdit` (`:113`) makes one effect's edit: `getProperties` (`:209`) resolves its mappings with `getValue`
        (`:227`). A parameter left out of the request leaves its properties untouched; one given as `null` empties
        them. `getCreate` (`:160`) takes the primary key from the properties; `getChange` (`:186`) from the object
        parameter.
      - `merge` (`:255`) folds a second effect on the same object into the first: create then modify is one create,
        modify then modify keeps the later value, anything then delete is one delete. Creating an object an earlier
        effect writes, or changing one after deleting it, is a 400.
   5. `holocron.appendEdits(drafts)`.
3. **`HolocronService.appendEdits`** (`holocron/holocron.service.ts:74`) → **`EditQueueRepository.append`**
   (`holocron/edit-queue/edit-queue.repository.ts:21`), as Holocron's service, in one transaction:
   - per object type, in RID order: `takeSequence` (`:92`) bumps its row in `holocron.edit_counter` and keeps it locked
     until the commit, so that type's actions commit in order;
   - every edit of the action on that type is inserted with that one sequence number.

   All of the action's edits are stored, or none. The edits come back with their sequence and time.
4. The response: `{ edits }`.

Nothing checks that a picked object exists. A `modify` of `99999999` is stored, and the merge skips it.

## 5. After the queue: indexation

> **Superseded** by [holocron.md](holocron.md) §4–§5, which describe indexation and generations as built (2026-11-28). This section uses the older names.

An edit becomes visible once its object type is indexed again (`HolocronService.runObjectTypeIndexation`):

1. **Drain:** the queued edits, up to the newest, are appended to the type's `edits` dataset as one Parquet file, then
   deleted from the queue.
2. **Merge** (a Forge job, `holocron_pipelines/merge.py`): the whole backing dataset plus every edit ever, each once,
   in sequence order, folded per object, into `v<N>/merged`.
3. **Index** (a Forge job, Holocron's runtime): all of `v<N>/merged` copied into the object database as the type's next
   table version, which goes live.

What runs an indexation today: only the publish of the type's latest merge recipe, so creating the type or changing its
schema. **Running an action doesn't, and the 6-hour schedule isn't built**, so an action's edits wait in the queue until
then.

## 6. Not built yet

| Missing | So today |
|---|---|
| A hot path | an edit isn't written to the object database when the action runs |
| An indexation after an action, or a schedule | edits wait in the queue for the type's next schema change |
| Running an action from the UI | only the API |
| More than one effect in the wizard | the API |
| Checks on the picked object | a modify or delete of an object that doesn't exist is stored and skipped |
| Submission criteria, permissions beyond read | whoever reads the action type and its object types may run it |
| Side effects (notifications, webhooks), action log, undo | none |
