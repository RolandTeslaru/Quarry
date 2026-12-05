# Purge

_Design, 2026-11-28; references revised 2026-12-05. Not built: trash and restore work; `POST /api/resources/purge` answers 501, and nothing empties
the trash._

**Purging** deletes a trashed resource for good: its Library row, every service's rows for it, and what it keeps
outside Postgres (files in the Lake, a Git repository, containers, index tables, timers). Trash is the reversible
step; purge isn't. It starts in Library, which asks each service holding something for the resource to clean up its
part, then deletes the Library row ([database.md](database.md) §4, [lineage.md](lineage.md) §7).

## 1. An example

Ana trashes the folder `Raw`: the datasets `orders` and `customers`, and the source `Warehouse` that syncs into them.
Everything under `Raw` reads as absent at once. Thirty days later the daily trash sweep finds `Raw` past its
retention and purges it, children first:

1. `Warehouse` (source): Data Connection deletes its syncs and the source. The recipes it published stay, as Forge's
   history.
2. `orders`, `customers` (datasets): Catalog deletes each one's files in the Lake (`<dataset rid>/`), then its rows.
3. `Raw` (folder): nothing outside the Library.
4. Each one's Library row goes, deepest first. Its grants, lineage edges, current recipe and output lock cascade.

Had a live transform elsewhere still read `orders`, the purge would go ahead all the same (§4): the transform's recipe
keeps `orders`' RID with nothing behind it, and its builds keep failing, as they have since `Raw` was trashed.

## 2. Terms

| Term | Meaning |
|---|---|
| **Trash** | `trashed_at` set on a resource: it and everything under it read as absent. Restorable |
| **Retention** | How long a trashed resource stays restorable: `Library.Resource.TRASH_RETENTION_DAYS`, 30, one global setting |
| **Root** | A resource trashed itself, not just under a trashed folder: what the trash lists, and what a purge starts from |
| **Handler** | A service's method that purges one resource type's own data: `@Purges(type)` |
| **Reference** | A row outside the purge pointing at a resource in it: a recipe reading a dataset, a source logging in with a credential. It keeps the RID after the purge (§4) |
| **Dangling reference** | A reference whose resource was purged: the RID stays, nothing is behind it |

## 3. How it runs

```mermaid
flowchart TB
    sweep["library.sweep.trash<br/>daily: roots past retention"] --> purge
    now["Purge now (trash tab)<br/>owner only"] --> purge

    purge["PurgeService.purge(root)"] --> tree["the root and everything under it<br/>(library.resource_ancestor), deepest first"]
    tree --> each{"each resource"}
    each --> handler["its type's handler<br/>@Purges(type): rows and storage"]
    handler --> row["its Library row deleted<br/>grants, lineage, pointers cascade"]
    row --> each
```

- **`@Purges(Library.Resource.Type.enum.dataset)`** marks a service's method `(rid) => Promise<void>` that deletes the
  type's rows in its own schema and its storage outside Postgres. It runs as the service: the owner's check happened
  when the purge was asked for. **It must be safe to run twice**: a purge that fails half-way is retried whole.
- **`PurgeService`** (Library, in the kernel) finds the handlers on boot, as `SweepService` finds sweeps (Nest's
  `DiscoveryService`), one per type; a type with none (folder, project) only loses its Library row.
- **Order:** deepest first, so a folder goes after what's in it (`library.resource.parent_rid` is `RESTRICT`).
  References don't order anything: none of them is a foreign key (§4).
- **One resource at a time.** A failure stops that root's purge where it is: nothing above the failed resource goes,
  and the next sweep tries again.
- **Triggers:** the daily sweep `library.sweep.trash` ([jobs.md](jobs.md) §4), for roots trashed more than 30 days ago;
  and **Purge now** from the trash tab, for a resource's owner ([gatekeeper.md](gatekeeper.md): purge is an owner
  action). Both go through `PurgeService.purge`.

## 4. References: kept, pointing at nothing

A purge deletes only what's in the trash, never anything outside it. A row elsewhere that points at a purged resource
keeps the RID with nothing behind it, a dangling reference. The resource holding it is broken the way trash already
broke it, shows the reference as deleted, and stays that way until someone points it elsewhere or purges it. Nothing
blocks a purge. Recipes, builds and jobs are never deleted: they're Forge's history.

These columns are `RESTRICT` foreign keys today. Each drops its foreign key and keeps its RID-format `CHECK`:

| Column | Points at | Once it's purged |
|---|---|---|
| `forge.recipe_input.resource_rid` | a dataset a recipe reads, a credential its runtime connects with, a source its code connects to | the recipe's builds fail |
| `forge.recipe_output.resource_rid` | the dataset a recipe writes | the recipe stays as history; the dataset's current-recipe pointer cascaded |
| `forge.recipe.producer_rid` | the workspace or source that published it | the recipe, its builds and jobs stay, with a deleted producer |
| `data_connection.source.credential_rid` | the credential a source logs in with | the source's syncs fail until it's given another credential. Not `SET NULL`: null means its type takes none |
| `data_connection.sync.output_dataset_rid` | the dataset a sync writes | the sync fails until it's pointed at another dataset |
| `ontology.object_type.backing_dataset_rid` | the dataset backing an object type | the object type can't be indexed |
| `ontology.link_type.a_object_type_rid`, `b_object_type_rid` | the object types a link type joins | the link type is broken |
| `ontology.action_type_object_type.object_type_rid` | an object type an action type writes | the action type is broken |

The others cascade: grants, lineage edges, the current-recipe pointer, output locks, Holocron's rows.

Reading one: a query that joins a dangling column to `library.resource` loses the row, so readers that show the
holder join it `left` and show the reference as deleted, with its RID. Gatekeeper finds no grants on a purged RID, so
any check against one fails.

**Warning at trash.** Trash is where the holders break, so trashing warns first: the dialog lists the live resources
outside the trashed subtree that reference anything in it, from the columns above ("Trashing `Prod DB` breaks: source
`Warehouse`"). The user can trash it anyway.

## 5. What each type's handler cleans

| Type | Its rows | Outside Postgres | Also |
|---|---|---|---|
| **dataset** (Catalog) | `catalog.dataset`: its branches, transactions and file changes cascade | its Lake prefix, `<dataset rid>/` (`Lake.deletePrefix`), first | — |
| **workspace** (Code Workspaces) | `code_workspace.*`, its check runs | its Git repository (`GitRepos.remove`); its IDE sessions' containers and volumes (the worker) | its published recipes stay (§4) |
| **source** (Data Connection) | the source, its syncs | — | its published recipes stay (§4) |
| **credential** (Keychain) | the credential | — | — |
| **object type** (Ontology, Holocron) | `ontology.object_type`; Holocron's rows cascade | its generation tables and loader logins on the index server | Holocron's folder for it (`/Holocron/<ontology>/Object types/<rid>`: its pipeline workspace, `edits`, merged datasets), purged as Holocron's account |
| **link type**, **action type** (Ontology) | their rows | — | — |
| **schedule** (Forge) | `forge.schedule`; its builds keep a null `schedule_rid` | its BullMQ timer | — |
| **lineage exploration** | its row | — | — |
| **folder**, **project** | none: only the Library row | — | — |

Each one deletes outside Postgres first, then its rows: a failure leaves the rows, so the retry knows what's left.

## 6. Open questions

- **Where a failure is kept.** A failed purge should say so in the trash tab: a reason and when it was
  last tried, on the Library row (`purge_error`, `purge_attempted_at`) or in a table of its own.
- **Holocron's hidden resources.** An object type's folder in Holocron's project isn't under the object type: its
  handler purges it, as Holocron's account, which owns it.
- **Live state elsewhere:** a running build or a check run on a resource being purged. Trash already makes it read as
  absent, so they fail; a purge waits until nothing is running for it.
- **Restore after purge:** none. The trash tab says when each root will be purged (`getPurgeAt`).
