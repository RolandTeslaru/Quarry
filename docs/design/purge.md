# Purge

_Design, 2026-11-28. Not built: trash and restore work; `POST /api/resources/purge` answers 501, and nothing empties
the trash._

**Purging** deletes a trashed resource for good: its Library row, every service's rows for it, and what it keeps
outside Postgres (files in the Lake, a Git repository, containers, index tables, timers). Trash is the reversible
step; purge isn't. It starts in Library, which asks each service holding something for the resource to clean up its
part, then deletes the Library row ([database.md](database.md) §4, [lineage.md](lineage.md) §7).

## 1. An example

Ana trashes the folder `Raw`: the datasets `orders` and `customers`, and the source `Warehouse` that syncs into them.
Everything under `Raw` reads as absent at once. Thirty days later the daily trash sweep finds `Raw` past its
retention and purges it, children first:

1. `Warehouse` (source): Data Connection deletes its syncs and the source, and Forge drops the recipes it published.
2. `orders`, `customers` (datasets): Catalog deletes each one's files in the Lake (`<dataset rid>/`), then its rows.
3. `Raw` (folder): nothing outside the Library.
4. Each one's Library row goes, deepest first. Its grants, lineage edges, current recipe and output lock cascade.

Had a live transform elsewhere still read `orders`, the purge of `orders` would stop there (§4): `orders` stays in
the trash, marked as blocked by that transform, until the transform stops reading it or is purged itself.

## 2. Terms

| Term | Meaning |
|---|---|
| **Trash** | `trashed_at` set on a resource: it and everything under it read as absent. Restorable |
| **Retention** | How long a trashed resource stays restorable: `Library.Resource.TRASH_RETENTION_DAYS`, 30, one global setting |
| **Root** | A resource trashed itself, not just under a trashed folder: what the trash lists, and what a purge starts from |
| **Handler** | A service's method that purges one resource type's own data: `@Purges(type)` |
| **Reference** | A live resource's row pointing at the one being purged: a recipe reading a dataset, a sync writing one, an object type backed by one |

## 3. How it runs

```mermaid
flowchart TB
    sweep["library.sweep.trash<br/>daily: roots past retention"] --> purge
    now["Purge now (trash tab)<br/>owner only"] --> purge

    purge["PurgeService.purge(root)"] --> tree["the root and everything under it<br/>(library.resource_ancestor), deepest first"]
    tree --> each{"each resource"}
    each --> refs{"referenced by<br/>a live resource?"}
    refs -- "yes" --> blocked["stays in the trash<br/>blocked, with who holds it"]
    refs -- "no" --> handler["its type's handler<br/>@Purges(type): rows and storage"]
    handler --> row["its Library row deleted<br/>grants, lineage, pointers cascade"]
    row --> each
```

- **`@Purges(Library.Resource.Type.enum.dataset)`** marks a service's method `(rid) => Promise<void>` that deletes the
  type's rows in its own schema and its storage outside Postgres. It runs as the service: the owner's check happened
  when the purge was asked for. **It must be safe to run twice**: a purge that fails half-way is retried whole.
- **`PurgeService`** (Library, in the kernel) finds the handlers on boot, as `SweepService` finds sweeps (Nest's
  `DiscoveryService`), one per type; a type with none (folder, project) only loses its Library row.
- **Order:** deepest first, so a folder goes after what's in it, and within a subtree what references goes before what
  it references (a source before the datasets it syncs into, a link type before its object types).
- **One resource at a time.** A failure stops that root's purge where it is: nothing above the failed resource goes,
  and the next sweep tries again.
- **Triggers:** the daily sweep `library.sweep.trash` ([jobs.md](jobs.md) §4), for roots trashed more than 30 days ago;
  and **Purge now** from the trash tab, for a resource's owner ([gatekeeper.md](gatekeeper.md): purge is an owner
  action). Both go through `PurgeService.purge`.

## 4. References from live resources

These rows `RESTRICT` the delete of another resource's Library row:

| Row | Points at | Held by |
|---|---|---|
| `forge.recipe_input` | a dataset a recipe reads, or a credential its runtime connects with | the recipe's producer (a workspace, a source) |
| `forge.recipe_output` | what a recipe writes | the producer |
| `forge.recipe.producer_rid` | the workspace or source that published it | Forge's history (below) |
| `data_connection.sync.output_dataset_rid` | the dataset a sync writes | the source |
| `data_connection.source.credential_rid` | the credential a source logs in with | the source |
| `ontology.object_type.backing_dataset_rid` | the dataset backing an object type | the object type |
| link and action types | the object types they use | the link or action type |

The others cascade: grants, lineage edges, the current-recipe pointer, output locks, Holocron's rows.

**Decision (recommended): refuse.** A resource still referenced by a live one isn't purged: it stays in the trash,
listed as blocked by the resources holding it, until they let go (a transform republished without the input, a sync
pointed elsewhere) or are purged themselves. A reference inside the same purge doesn't block: the order handles it.
The other way, **detach**, deletes the holder's reference (its recipe rows, its sync) so the holder breaks on its next
use. It's what Foundry does, but it silently changes resources nobody trashed.

## 5. What each type's handler cleans

| Type | Its rows | Outside Postgres | Also |
|---|---|---|---|
| **dataset** (Catalog) | `catalog.dataset`: its branches, transactions and file changes cascade | its Lake prefix, `<dataset rid>/` (`Lake.deletePrefix`), first | — |
| **workspace** (Code Workspaces) | `code_workspace.*`, its check runs | its Git repository (`GitRepos.remove`); its IDE sessions' containers and volumes (the worker) | its published recipes (Forge) |
| **source** (Data Connection) | the source, its syncs | — | its published recipes (Forge) |
| **credential** (Keychain) | the credential | — | — |
| **object type** (Ontology, Holocron) | `ontology.object_type`; Holocron's rows cascade | its generation tables and loader logins on the index server | Holocron's folder for it (`/Holocron/<ontology>/Object types/<rid>`: its pipeline workspace, `edits`, merged datasets), purged as Holocron's account |
| **link type**, **action type** (Ontology) | their rows | — | — |
| **schedule** (Forge) | `forge.schedule`; its builds keep a null `schedule_rid` | its BullMQ timer | — |
| **lineage exploration** | its row | — | — |
| **folder**, **project** | none: only the Library row | — | — |

Each one deletes outside Postgres first, then its rows: a failure leaves the rows, so the retry knows what's left.

## 6. Open questions

- **Forge's history.** A recipe is immutable history, and its jobs point at it (`forge.job.recipe_rid`, `RESTRICT`).
  Purging a workspace or a source has to choose: delete the builds, jobs and recipes it ever published (their history
  goes, from other datasets' build lists too), or loosen `forge.recipe.producer_rid` to `SET NULL` so the history
  stays with an unknown producer. Keeping history is the usual choice.
- **Where a failure is kept.** A blocked or failed purge should say so in the trash tab: a reason and when it was
  last tried, on the Library row (`purge_error`, `purge_attempted_at`) or in a table of its own.
- **Holocron's hidden resources.** An object type's folder in Holocron's project isn't under the object type: its
  handler purges it, as Holocron's account, which owns it.
- **Live state elsewhere:** a running build or a check run on a resource being purged. Trash already makes it read as
  absent, so they fail; a purge waits until nothing is running for it.
- **Restore after purge:** none. The trash tab says when each root will be purged (`getPurgeAt`).
