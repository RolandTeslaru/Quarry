# Purge

[TrashService](../../platform/kernel/services/Library/services/trash/trash.service.ts) coordinates
the resource lifecycle. Application services register handlers for their own resource types.

**Purging** deletes a trashed resource for good: every service's rows for it, and what it keeps outside Postgres
(files in the Lake, a Git repository, containers, timers, recipes it published). Trash is the reversible step; purge
isn't.

Its `library.resource` row stays, marked `purged_at`: a **tombstone**. Recipes, builds, jobs, audit events and other
resources may still name it, through foreign keys that never move; the weekly **graveyard sweep** deletes a tombstone
once nothing refers to it any more. Purge never blocks on a reference, and never deletes history.

## 1. An example

Ana trashes the folder `Raw` on 1 March. It holds the source `Warehouse`, with one sync writing the dataset `orders`,
and a sub-folder `Old` with the dataset `customers_2024`. Everything under `Raw` reads as absent at once; only `Raw`
is in the trash list.

On 31 March the daily trash sweep finds `Raw` past its 30 days and purges it:

1. **Checked first.** Every type under `Raw` has a handler (source, dataset; folders need none). Had one been an
   object type, the whole purge would be refused, nothing changed, and `Raw` left in the trash for the next run.
2. **Marked started.** `Raw`, `Warehouse`, `orders`, `Old` and `customers_2024` get `purge_started_at`; the four under
   `Raw` also get its `trashed_at` and `trashed_by`. From here none of them can be restored or listed in the trash.
3. **Handlers, deepest first:** `customers_2024` (its storage prefix, Catalog heads and dataset row), then `Warehouse` (its recipes
   taken down, then its row and its sync's), `orders`, and the folders, which have nothing of their own.
4. **Marked purged.** All five get `purged_at`. They're tombstones now.

`orders` keeps the recipes that once wrote it, and its builds and jobs, as Forge's history: `forge.recipe_output`
still points at its tombstone. A week later the graveyard sweep deletes `customers_2024`'s tombstone (nothing names
it), then `Old`'s (now empty), and keeps `orders`', `Warehouse`'s and `Raw`'s, which recipes or children still name.

## 2. Terms

| Term | Meaning |
|---|---|
| **Trash** | `trashed_at` set on a resource: it and everything under it read as absent. Restorable |
| **Root** | A resource trashed itself, not just under a trashed folder: what the trash lists, and what a purge starts from |
| **Retention** | How long a root stays restorable: `Library.Resource.TRASH_RETENTION_DAYS`, 30, one global setting |
| **Handler** | A service's private method that purges one resource type's own data: `@Purges(type)` |
| **Tombstone** | A purged resource's `library.resource` row: `purged_at` set, kept while anything refers to it |
| **Graveyard** | The tombstones. The weekly sweep deletes those nothing refers to |

## 3. How a purge runs

`TrashService` (Library, in the kernel) owns the trash: trash, list, restore, purge, and both sweeps. Callers reach it
through `POST /api/resources/purge` (the trash tab's **Purge**, `purgeMany`) and the daily sweep.

`TrashService.purge(principal, rid)`:

1. **Refusals, before anything changes.** A type with no handler: 501 (projects and folders need none). Not `manage`
   on it (an owner action, [gatekeeper.md](gatekeeper.md)): 403. Not trashed itself: 409. Then the whole subtree
   (`getSubtree`, from `library.resource_ancestor`, deepest first): any type in it with no handler refuses the purge,
   501.
2. **Started** (`markPurgeStartedMany`): every resource in the subtree gets `purge_started_at`, kept on a retry. Those
   only under the root take its `trashed_at` and `trashed_by`, so every tombstone is trashed itself (the schema's
   check, `purge_started_at` only with `trashed_at`); one trashed itself earlier keeps its own time. From here none is
   listed in the trash (`trashed`) or restored (`restore`): both skip a started purge.
3. **Handlers, deepest first** (`runPurgeHandler`), so a folder comes after what's in it. A project or folder has none:
   its row is all it has.
4. **Purged** (`markPurgedMany`): every one gets `purged_at`, kept on a retry.

**A crash is finished by running it again.** Handlers must be safe to run twice; the marks keep their first times.
Nothing lists a started purge, so the daily sweep reruns any started more than an hour ago and never finished.

**Handlers** (`@Purges(type)`, `services/trash/purges.decorator.ts`) are private methods at the bottom of the service
owning the type, `(rid) => Promise<void>`. `TrashService` finds them on boot (Nest's `DiscoveryService`, as
`SweepService` finds sweeps); two different handlers for one type fail the boot. Each runs as its service
(`Principal.SELF`): the owner was checked when the purge was asked for. Each deletes outside Postgres first, then its
rows, with `@AllowTrashed()` on the repository's `delete`: a crash leaves the rows for the rerun.

**Another application's data** goes through that application's facade, outside the handler's transaction, before its
rows: a source's and a workspace's recipes (`forge.recipes.removePublisher`), a workspace's IDE sessions
(`kubes.environs.deleteMany`), a link type's lookup indexes (Holocron's `syncLookupIndexes`). Lineage edges a resource
declared go through `library.lineage.removeAll`, through the owning service.

## 4. References keep pointing at the tombstone

Every foreign key to `library.resource` stays as it is. A purge deletes the resource's own rows and storage; a row
elsewhere that names it keeps naming it, and the tombstone answers. Recipes, builds, jobs and audit events are never
deleted: they're history.

| Column | Points at | After the purge |
|---|---|---|
| `forge.recipe.producer_rid` | the workspace or source that published it | the recipe, its builds and jobs stay, their producer a tombstone |
| `forge.recipe_input.resource_rid`, `recipe_output.resource_rid` | what a recipe read and wrote | the recipe stays as history. A purged producer's recipes are taken down first (`removePublisher`): no dataset's current recipe is a purged producer's |
| `forge.build.schedule_rid` | the schedule that started a build | the build keeps its schedule's RID |
| `data_connection.source.credential_rid` | the credential a source logs in with | the source can't connect until it's given another |
| `ontology.object_type.backing_dataset_rid` | the dataset backing an object type | the object type can't be indexed |
| `library.resource.parent_rid` | the folder or project it's in | a child's tombstone keeps its folder's |

The rest cascade when a tombstone is finally deleted: grants, ancestry, lineage edges, Holocron's rows. Audit events
hold no foreign key: each stores its resource's name as it was ([audit.md](audit.md)).

## 5. What each type's handler cleans

| Type | Service | Outside Postgres, first | Its rows |
|---|---|---|---|
| **dataset** | [DatasetService](../../applications/datasets/microservice/src/dataset.service.ts) | Resource storage prefix | Catalog heads and dataset row |
| **mediaset** | [MediasetService](../../applications/mediasets/microservice/src/mediaset.service.ts) | Resource storage prefix | Catalog heads and mediaset row |
| **object exploration** | ObjectExplorerService | — | Exploration row |
| **constellation** | ConstellationService | — | Constellation row |
| **source** | `SourceService` (Data Connection) | its recipes taken down on every branch, and its lineage (`PublisherService.unpublish`) | the source; its syncs cascade |
| **workspace** | `CodeWorkspaceService` | every user's IDE session, with its volume (`IDESessionService.deleteAll`); its Git repository (`GitRepos.remove`); its recipes and lineage (`PublisherService.unpublish`) | `code_workspace.workspace`; its check runs cascade |
| **credential** | `KeychainService` | — | the credential |
| **schedule** | `ScheduleService` (Forge) | its BullMQ timer | `forge.schedule` |
| **lineage exploration** | `ExplorationService` | — | its row |
| **action type** | `ActionTypeService` (Ontology) | — | its row and the associations to affected types |
| **link type** | `LinkTypeService` (Ontology) | its lineage, then, after its row, its object types' lookup indexes synced without its keys | its row |
| **folder**, **project** | none | — | none: only its Library row, the tombstone |
| **object type** | not built: refused (501), and so is a folder holding one | | |

A running check run on a purged workspace finds its row gone at its next report and stops as a canceled one does; a
trashed workspace can't publish what it finishes.

**Object types** are open. A purge would take its link types with it (on either side, or as their intermediary), and
refuse while an action type writes it: an action type with one effect gone is a different action someone should
decide on. It would drop its generation tables and loader logins on the index server, its Holocron records, its
generation recipe, and Holocron's hidden pipeline workspace and datasets for it ([holocron.md](holocron.md)). Each
object type's index is its own: none needs reindexing when another goes.

## 6. Sweeps

| Sweep | Every | What it does |
|---|---|---|
| `library.sweep.trash` (`TrashService.sweepTrash`) | day | Purges, oldest first, each root trashed more than 30 days ago, and each purge started more than an hour ago (`STUCK_AFTER_MS`) and never finished. One that fails (a type with no handler under it) is logged and stays for the next run |
| `library.sweep.graveyard` (`TrashService.sweepGraveyard`) | week | Deletes each tombstone, deepest first, in its own transaction: a folder emptied in the run goes in it too. One something still refers to is refused by its `RESTRICT` and kept |

Both run as the system (`Principal.SELF`), which Gatekeeper treats as owner of everything. `ResourceRepository.listDue`
and `listPurged` pick their resources. Like every `@Sweep`, each fires its first tick when the server starts.

What the graveyard keeps for good: anything Forge's history names. A workspace or source that published a recipe, and
a dataset a recipe read or wrote, stay tombstones; explorations, credentials, schedules, action and link types, unused
datasets and the folders they leave empty are deleted.

## 7. Open questions

- **Where a failure is kept.** A purge the sweep can't finish says so only in the log. The trash tab could show a reason
  and when it was last tried (`purge_error`, `purge_attempted_at`).
- **Object types** (§5).
- **A hidden descendant.** The subtree is read as the person purging; grants pass down from the folder, so an owner
  sees everything under it. A resource they couldn't see would be left under a purged folder rather than block it.
- **Restore after purge:** none. The trash tab says when each root will be purged (`getPurgeAt`).
