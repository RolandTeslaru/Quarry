# Historical investigation · Test repair

> This is a record of a past repair. Its failures, commands and test counts refer to the revision
> investigated. Use [Testing](testing.md) for current workspaces and isolation requirements.

_2026-11-21. The test suites stopped compiling after the Holocron, Kinetics and Catalog work on `holocron-indexation`.
This is the brief for repairing them, and where the result is recorded (§5). How tests run and stay isolated:
[testing.md](testing.md)._

## 1. Where it stands

Type errors per workspace, from `npx tsc --noEmit -p tsconfig.test.json` (the main `tsconfig.json` leaves tests out):

| Workspace | Errors | Files |
|---|---|---|
| `applications/ontology/microservice` | 78 | `action-types` 17, `kinetic` 16, `holocron` 16, `link-types` 12, `object-types` 8, `edit-queue` 5 (all `test/ontology/*.test.ts`) |
| `libraries/shared` | 16 | `domain/Ontology/tests/Validation.test.ts` 10, `domain/CodeWorkspace/CI/tests/Check.test.ts` 5, `domain/LineageExplorer/tests/Legend.test.ts` 1 |
| `applications/forge/microservice` | 6 | `test/forge/staleness.test.ts` 3, `test/forge/output-files.test.ts` 2, `test/support/forge-fixtures.ts` 1 |
| `applications/code-workspace/microservice` | 4 | `test/code-workspace/template.test.ts` 2, `test/e2e/forge-agent.e2e.test.ts` 1, `test/code-workspace/check-publishing.test.ts` 1 |
| `applications/catalog/microservice` | 1 | `test/support/catalog-fixtures.ts` |
| `platform/server` | 1 | `test/e2e/lineage.e2e.test.ts` |
| `applications/data-connection/microservice` | 0 | |

Nothing failed at runtime yet that we know of: the suites don't get that far.

## 2. What changed under them

The production code is right; the tests use names and shapes that no longer exist. Known renames (old → new):

**Action types and Kinetics**
- `ActionType.rule` → `ActionType.effects`: an ordered array, at least one, at most one `create`. Each effect names the
  object type it writes (`effect.objectTypeRid`); the action type no longer has one `objectTypeRid`.
- `ActionTypeService.get` returns `{ actionType, objectTypeRids }`.
- `Ontology.Action` is gone: a run's values are checked by `Ontology.Validation.Action.validate`, inside
  `KineticService.executeAction`.
- Branded types throughout (`Property.ApiName`, `ActionType.Parameter.ApiName`, RIDs): plain strings need the schema's
  `.parse(...)` or a branded fixture.

**Holocron** (now its own domain: `import { Holocron } from '@quarry/shared/domain'`, no longer `Ontology.Holocron`)
- `Ontology.HolocronEventListener` → `Holocron.EventListener` (`RecipeChanged`, `BackingDatasetUpdated`, `JobFailed`).
- `Ontology.API.Runtime` → `Holocron.API.Generation`: `openIndexVersion` → `open`, `commitIndexVersion` → `commit`
  with `{ source: { datasetRid, sequence } }` (was `{ inputs: Record<rid, sequence> }`), `abortIndexVersion` → `abort`.
  Routes: `/api/ontology/object-types/:rid/generations/{open,commit,abort}`.
- `Holocron.Transform` is gone: a `type: 'holocron'` runtime config has no `transform` field.
- `HolocronService`: the object-type methods moved to `holocron.objectType` (`ObjectTypeMethods`,
  `holocron/methods/holocron-object-type.methods.service.ts`):
  - `openIndexVersion` / `commitIndexVersion` / `abortIndexVersion` / `getLiveIndexVersions` →
    `objectType.openGeneration` / `commitGeneration` / `abortGeneration` / `getLiveGenerations`. A live generation is
    `{ generation, jobRid }` (was `{ version, jobRid }`).
  - `runObjectTypeIndexation(rid)` → `objectType.startIndexation(principal, rid)`; `initializeObjectType` →
    `objectType.initialize`; `replaceObjectType` → `objectType.replace`.
  - `appendEdits(drafts)` → `appendEdits(objectTypes, drafts)`: it also applies the edits to the live generation.
- The tabular index moved to `holocron/object-database/tabular/` (`TabularIndexRepository`, `TabularIndexDatabase`):
  - `IndexedResource` → `TableFamily`; `VersionTable` → `GenerationTable` (`.version` → `.generation`);
    `LiveVersion` → `LiveGeneration`.
  - `getLiveVersion` / `getNextVersion` / `openVersion` / `commitVersion` / `abortVersion` → `getLiveGeneration` /
    `getNextGeneration` / `openGeneration` / `commitGeneration` / `abortGeneration`.
  - `commitGeneration(principal, family, jobRid, source, lookupColumns, primaryKeyColumn, getCatchUpEdits)`:
    `source` is `{ datasetRid, sequence }`, `getCatchUpEdits` a function returning the edits to apply first (`async () => []`
    for none).
  - Tables are `ot_<uuid>_g<n>` (were `_v<n>`). `TabularIndexDB` → `TabularDB`, its `Index` row → `Generation`;
    `bookkeeping.index` has `generation`, `source_dataset_rid`, `source_sequence` (were `version`, `inputs`).
- `ObjectDatabaseService` (`holocron/object-database/`) sits between: `openGeneration(objectType)`,
  `commitGeneration(objectType, jobRid, source, getCatchUpEdits)`, `abortGeneration(rid)`, `getLiveGenerations`,
  `applyEdits(objectTypes, edits)`.

**Catalog, Forge, Code Workspaces** (older; find the exact change with `git log -p` on the file the error points at)
- Catalog: `CatalogStorage` is gone. Reads are on `CatalogService`; writes go through
  `catalog.transaction.begin(principal, datasetRid, kind, provenance).writeFromJson(...)/.writeFromJsonToParquet(...).commit()`.
- Forge: `Forge.Recipe.RuntimeConfig` → `Forge.Runtime.Config`; a job's runtime request carries `lastJob`.
- Code Workspaces: `CheckManifest` / `Check.Manifest` and the template loader changed (`RepositoryTemplate`); `CodeTransform`
  → `CodeWorkspace.Transform`.

If an error isn't covered here, the change is in git: `git log --oneline -- <file the test imports>`, then `git show`.

## 3. Rules

- **Tests only.** Change files under `test/`, `tests/` and their `support/` fixtures. Never `src/`, migrations, the
  frontend, or other docs. The user is editing `platform/frontend` at the same time: don't touch it.
- **Keep each test's intent.** Move it to the new API; don't weaken what it checks. A test of something removed on
  purpose (`Ontology.Action`, `Holocron.Transform`, `inputs` maps) is adapted to what replaced it, or deleted if
  nothing did, and listed in §5.
- **A real bug is not yours to fix.** If a test fails because production code is wrong, leave `src/` alone: mark it
  `it.skip` with a `// test-repair: <why>` comment and describe it in §5.
- **Branch and git:** work in `~/Desktop/Quarry` on `holocron-indexation`; don't switch branches, commit or push.
  Stage the test files you change (`git add`), nothing else.
- **Running:** the dev stack's Postgres and Redis (on overlord) must be reachable. Tests use their own databases
  (`quarry_test`, `quarry_ontology_index_test`, Redis database 15, a temporary Git root), rebuilt every run, so they
  never touch dev data. Run one workspace at a time, never two runs at once: they'd drop each other's databases.

## 4. How

1. Per workspace, smallest first: `npx tsc --noEmit -p tsconfig.test.json` until it reports nothing.
2. Then run it: `npm test -w <workspace>`. Fix what fails for the reasons in §2.
3. Repeat for each workspace in §1. Finish with the full `npm test` from the root.

## 5. Results

_2026-11-21, on `holocron-indexation`. Test files only, all staged; nothing in `src/`, migrations, the frontend or
`platform/kernel/testing/`. Last full `npm test` from the root: everything green but Data Connection's sync e2e, fixed
after it (below) and rerun on its own: 68 passed, 1 skipped._

| Workspace | Type errors | Passing / failing / skipped |
|---|---|---|
| `libraries/shared` | 16 → 0 | 112 / 0 / 0 |
| `applications/catalog/microservice` | 1 → 0 | 35 / 0 / 0 |
| `applications/data-connection/microservice` | 0 → 0 | 68 / 0 / 1 (already skipped: a finished job's token, open since 2026-11-14) |
| `applications/forge/microservice` | 6 → 0 | 121 / 0 / 1 |
| `applications/code-workspace/microservice` | 4 → 0 | 76 / 0 / 0 |
| `applications/lineage-explorer/microservice` | 0 → 0 | 10 / 0 / 0 |
| `applications/ontology/microservice` | 78 → 0 | 57 / 0 / 2 |
| `platform/server` | 1 → 0 | 51 / 0 / 0 |
| `applications/code-workspace/runtime` | no `tsconfig.test.json` | 3 / 0 / 0 |

`generations.test.ts` (ontology) and `platform/server/test/infra/cache.test.ts` were added and staged by someone else
during the repair. They aren't part of it, but they pass and are counted above.

**Nothing deleted.** Moved to the new names in §2, plus these, adapted because what they tested changed on purpose:

- **Catalog:** `CatalogStorage` is gone. Uploads and schema edits go through `TransactionService`, and `upload` returns
  the schema, not `{ dataset, schema }`. Reads go through `CatalogService`.
- **Runtime config:** `Forge.Runtime.Config`'s code-workspace entry renamed `inputs` / `outputs` to `inputMapping` /
  `outputMapping` and gained `lastRunParameters` (default `[]`). Expected configs and manifests include it now.
  `CI.Check.Manifest` → `CI.Manifest`, `FileStorage` → `Lake`.
- **check-publishing, "an output in a folder that doesn't exist":** `LibraryService.ensureDestination` (ad20eea)
  creates missing folders as `mkdir -p` would, so that output now publishes. The test is now "an output in a project
  that doesn't exist", which is still refused with Not found.
- **forge-agent e2e:** since cc6d652 a job's token is scoped to its recipe's producer, dependencies, inputs and outputs,
  by exact RID. The test publishes with the datasets' project as producer, so the job's clone of the workspace got a
  404 ("Clone failed with exit code 128"). Its recipes now declare `dependencies: { [workspaceRid]: 'read' }`.
- **template.test.ts:** its transforms-python path has resolved to `applications/applications/…` since the test moved
  into the microservice, so its four Python tests were skipped without anyone noticing. With the path fixed they run
  and pass. One expectation gained `lastRunParameters: []`.
- **Ontology requests:** requests that were plain literals now go through their API schema's `.parse`, as the
  controllers do, which gives them their brands. An action type's request has no `objectTypeRid`. Object parameters
  are `type: 'objectRef'` with their `objectTypeRid`, and `get` also returns `objectTypeRids`. In the object type
  refusal test the title `title` became `headline`, because `title` is a reserved API name now and the schema refuses
  it before the service sees it.
- **Holocron:** the tests use the generation API: `objectType.openGeneration` / `commitGeneration` /
  `abortGeneration` / `getLiveGenerations` (`{ generation, jobRid }`, tables `_g<n>`). The tabular index's pointer is
  checked through `source_dataset_rid` / `source_sequence`, and its commits pass `getCatchUpEdits` returning none.
- **kinetic, "runs through the main server":** a create's properties include its generated primary key, as the first
  test in that file asserts. The expectation now includes `nodeId`.
- **Environment, since the infra moved to overlord (2026-11-15):**
  - The tabular index's loader-login test now tries the job's login at the index server address this process uses
    (`HOLOCRON_TABULAR_INDEX_DATABASE_URL`). `platform/kernel/testing/ontology-index-test-env.ts` still sets
    `HOLOCRON_TABULAR_INDEX_JOB_HOST=localhost:5433`, which nothing listens on any more. It's outside `test/`, so it
    was left alone and is worth fixing there.
  - Data Connection's sync e2e pointed its container at `host.docker.internal:5432`. It now uses the dev Postgres's
    own host, and `host.docker.internal` only when that host is localhost.

**Skipped, pointing at production bugs** (`// test-repair:` in each):

1. **Forge, `build-targets`, "refuses a target nothing builds":** returns 500, not 409. `getTargetRecipes` no longer
   refuses an upstream target that nothing builds: 98c33c9 dropped the `forDatasets.get` every target type used to go
   through. The empty build then reaches `StalenessService.get` → `LineageRepository.walk` with no RIDs, and
   `where rid in ()` is a SQL syntax error.
2. **Ontology, `object-types`, "declares its lineage" and "is replaced whole…":** the object type's own edge
   (backing dataset → object type, declared by `ObjectTypeRepository.create` / `replace`) is wiped when its pipeline
   publishes the generation recipe with the object type as producer. Forge's `RecipeRepository.publish` calls
   `lineage.declare(producerRid = objectType.rid, …)`, which replaces every edge that RID declared. Only
   merged dataset → object type is left, after create and after replace. The second test also checks a replace's
   mapping health and its refusal of a bad title, and those checks are skipped with it.

   **Fixed (2026-11-28):** Forge's lineage goes into datasets only. `RecipeRepository.publish` writes edges into a
   recipe's dataset outputs, and a producer that writes no dataset, before or now, replaces nothing. The generation
   recipe keeps the object type as producer and declares no edge, so the object type's own backing dataset → object
   type stays, and Holocron's `edits` and `v<N>/merged` stay out of the object type's lineage. Its merge recipe's
   edges, backing dataset and `edits` → `v<N>/merged`, are unchanged: staleness walks them. `lineage.declare` was
   renamed `lineage.replace`. Both tests are unskipped and pass. An existing object type is repaired by one save: its
   replace swaps the old `merged` → object type, which it signed too, for backing dataset → object type.
   (The earlier plan, the type's Holocron folder as producer, would have kept a second edge into the object type
   for no reader.)
