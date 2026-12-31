# Quarry documentation

Start with [what Quarry does and how to run it](../README.md). [Architecture](../ARCHITECTURE.md)
traces a request, a build and an ontology refresh across the platform.

## Working with data

| Task | Guide |
| --- | --- |
| Work through a project with an agent | [MCP tools and workflows](design/mcp.md) |
| Connect a system, test a connection or run a sync | [Data Connection](design/data-connection.md) · [Keychain](design/keychain.md) |
| Write a connector | [Connector templates](design/connectors.md) |
| Read an earlier version, apply a schema or inspect files | [Datasets](design/datasets.md) · [Catalog](design/catalog.md) · [Storage](design/catalog-storage.md) |
| Upload a batch of media and follow a file across versions | [Mediasets](design/mediasets.md) |
| Write and preview Python transforms | [Code Workspaces](design/code-workspaces/README.md) · [Python API](design/transforms.md) |
| Understand a build or automate it | [Forge](design/forge.md) · [Schedules](design/schedules.md) · [Job runners](design/forge-runtimes.md) |
| Trace dependencies and identify stale datasets | [Lineage](design/lineage.md) |
| Model objects, execute actions and understand reindexing | [Ontology](design/ontology.md) · [Kinetics](design/kinetics.md) · [Holocron](design/holocron.md) |

## Working on Quarry

| Task | Guide |
| --- | --- |
| Find a package or follow a request | [Repository layout](design/architecture.md) · [Running processes](design/architecture-today.md) |
| Add a screen | [Frontend](design/frontend.md) · [Typography](design/typography.md) · [Standard UI](../libraries/standard-ui/README.md) |
| Understand a database write | [Schema ownership](design/database.md) · [Service transactions](design/service-transactions.md) |
| Trace an access decision or resource deletion | [Gatekeeper](design/gatekeeper.md) · [Row-level security](design/gatekeeper-and-rls.md) · [Audit](design/audit.md) · [Purge](design/purge.md) |
| Follow background work or live updates | [Queues and sweeps](design/jobs.md) · [Outbox delivery](design/durable-queues.md) · [Realtime](design/realtime.md) |
| Configure compute | [Kubes](design/kubes.md) · [Cluster and worktree settings](../ARCHITECTURE.md#runtime-and-local-development) |
| Check a change | [Testing and isolation](design/testing.md) · [Engineering principles](engineering/principles.md) · [Reference implementations](engineering/reference-implementations.md) |

## Status and design history

The [roadmap](roadmap.md) separates implemented behavior from open design questions.
The [service split](design/architecture-split.md), [earlier indexer design](design/ontology-indexer.md)
and [test repair](design/test-repair.md) record earlier work. [Access tokens](design/access-tokens.md),
[global branching](design/global-branching.md) and [Search Around](design/search-around.md) describe
proposals or research. [Messaging, agents and resource versions](design/agents-and-messaging.md)
connects thread forks, AI Hub, Automator, manifests and pull requests in Quarry.
The [research collection](research) covers external systems.

When a behavior changes, update the owning guide alongside the implementation. Link to the contract,
migration or entry point for details that change frequently. Earlier design text is available through
`git log -- <path>`.
