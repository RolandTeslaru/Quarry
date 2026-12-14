# Capability status and open work

Use the [guide index](README.md) for operating instructions and [Architecture](../ARCHITECTURE.md)
for the runtime. This page distinguishes available workflows from partial implementations and proposals.
The open items have no implied delivery order.

## Implemented workflows

| Area | Available in the current implementation |
| --- | --- |
| [Data Connection](design/data-connection.md) | Source configuration, connector probes, snapshot syncs and Forge build history |
| [Datasets](design/datasets.md) and [Mediasets](design/mediasets.md) | Versioned file collections, dataset schemas, previews, statistics, batch media uploads and item history |
| [Code Workspaces](design/code-workspaces/README.md) | Browser IDE, working-copy previews, Git pushes, checks and publication of Python transforms |
| [Forge](design/forge.md) | Resource builds, dependency planning, staleness, retries, cancellation and a [schedule editor](design/schedules.md) |
| [Lineage Explorer](design/lineage.md) | Saved graphs, upstream and downstream expansion, branch selection and staleness highlighting |
| [Ontology Studio](design/ontology.md) | Object properties and mappings, link and action definitions, action execution and [Holocron indexing](design/holocron.md) |
| [Library](design/purge.md) | Projects, folders, trash, restore, impact checks and permanent purge for supported resource types |

## Where the implementation stops

- **Scheduling syncs.** The [sync service](../applications/data-connection/microservice/src/services/sync/sync.service.ts)
  persists a schedule field. It does not create a Forge schedule. Use a forced Forge schedule on the
  output dataset. The [sync publisher](../applications/data-connection/microservice/src/services/publisher/publisher.service.ts)
  currently publishes snapshots even when the connector has incremental query helpers.
- **Workspace transforms.** [The runner](../applications/code-workspace/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
  supplies declared credentials but sends an empty source map. The branch, pull request and settings
  pages are placeholders. Git checks can publish recipes by branch, while builds currently run on `main`.
- **Object exploration.** [Object Explorer](../platform/frontend/src/apps/object-explorer/components/ExplorationApp.tsx)
  and [Constellation](../platform/frontend/src/apps/constellation/components/ConstellationApp.tsx)
  can create and open saved resources. Interactive filtering and traversing linked objects are incomplete.
- **Removing object types.** [TrashService](../platform/kernel/services/Library/services/trash/trash.service.ts)
  requires a purge handler for every non-container type in a subtree. Object types have no handler yet.
- **Action history.** [Kinetics](design/kinetics.md) produces ordered edits. An action-level undo workflow
  is separate from edit persistence and reindexing.

## Design questions

- How should a sync's existing schedule value migrate to a Forge schedule? How should an incremental
  cursor advance with a successful dataset commit?
- Which read path should serve link traversal, including relationships backed by a join dataset?
  [Search Around](design/search-around.md) collects research and possible interactions.
- How should ownership transfer when the creator of a schedule leaves a workspace?
- What should happen to dependent links, actions, pipelines and index tables when permanently deleting
  an object type?

[Personal access tokens](design/access-tokens.md), [alternative administrator rules](design/gatekeeper-refactor.md)
and [global branching](design/global-branching.md) are proposals. Pipeline authoring uses Code Workspaces.
A visual Pipeline Builder is outside the product scope.
