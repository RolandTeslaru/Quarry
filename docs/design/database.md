# Database map

Quarry uses one workspace database and a separate PostgreSQL server for the tabular index.
Local GoTrue uses a separate database on the workspace PostgreSQL instance. Files live in
[object storage](catalog-storage.md). Workspace administrators can inspect the live database at
`/architecture` through the [schema map](../../applications/architecture/microservice/src/services/schema-map).

## Migrations

[Bootstrap](../../platform/server/src/api.ts) calls [migrateAll](../../platform/kernel/db/migrator.ts)
before creating the Nest application. The migrator visits the workspace schemas in dependency order,
reads numbered SQL files by name and keeps a Kysely migration history in each schema.
`npm run migrate` targets the workspace database. The
[index module](../../applications/ontology-storage/microservice/src/services/tabular/tabular.database.ts)
runs its own migrations at startup with the migration URL and connects as `holocron_service` for normal work.

Read the full [migration sequence](../../platform/server/migrations) for a schema. For example, the
original Catalog migration creates dataset tables that the Datasets migration later moves.
A database that has already applied a file will not replay it when its contents change.

## Schema ownership

| Workspace schema | Principal records or responsibility |
| --- | --- |
| [foundations](../../platform/server/migrations/foundations) | Common database types, identity settings and roles |
| [durable](../../platform/server/migrations/durable) | Outbox messages and event listeners |
| [identity](../../platform/server/migrations/identity) | Members, groups and memberships |
| [library](../../platform/server/migrations/library) | Resource types, resources, ancestors and directed lineage edges |
| [gatekeeper](../../platform/server/migrations/gatekeeper) | Roles, user and group grants, effective ranks and access policies |
| [keychain](../../platform/server/migrations/keychain) | Credential templates referenced by ID and encrypted values |
| [catalog](../../platform/server/migrations/catalog) | Resource heads, transactions and file changes |
| [datasets](../../platform/server/migrations/datasets) | Dataset subtype and tabular views |
| [mediasets](../../platform/server/migrations/mediasets) | Collection settings and immutable items |
| [data_connection](../../platform/server/migrations/data_connection) | Sources and sync definitions. Run history comes from Forge. |
| [code_workspace](../../platform/server/migrations/code_workspace) | Workspaces and check runs. Git objects live under `QUARRY_GIT_ROOT`. |
| [forge](../../platform/server/migrations/forge) | Recipes, input and output relations, current pointers, builds, jobs, locks and schedules |
| [lineage_explorer](../../platform/server/migrations/lineage_explorer) | Saved exploration documents. Library owns the actual dependency edges. |
| [object_explorer](../../platform/server/migrations/object_explorer) and [constellation](../../platform/server/migrations/constellation) | Exploration and constellation resources |
| [ontology](../../platform/server/migrations/ontology) | Ontologies, object types, link types, action types and affected object types |
| [holocron](../../platform/server/migrations/holocron) | Indexing pipelines |
| [ontology_storage](../../platform/server/migrations/ontology_storage) | Pending edits and sequence counters, generation history, leases and the live generation per type and branch |
| [audit](../../platform/server/migrations/audit) | Access events and change triggers |

## Resource identity

Library holds the common fields. Subtype tables use the same RID and constrain the resource type.
A resource can move without changing references. [Purge](purge.md) can retain a tombstone while
history still refers to it.

[Resource heads](../../platform/server/migrations/catalog/006_resource_heads.sql) are keyed by
`(target_rid, branch)`. A [commit](catalog.md) gives the transaction its sequence.
The [media item foreign key](../../platform/server/migrations/mediasets/003_item_mediaset.sql)
uses the unique [transaction and target pair](../../platform/server/migrations/catalog/008_transaction_target.sql).
A [dataset view](../../platform/server/migrations/catalog/006_resource_heads.sql) additionally references
the transaction's branch and sequence. [Moving the dataset tables](../../platform/server/migrations/datasets/001_initial.sql)
preserved the RID prefix and HTTP namespace. A [payload migration](../../platform/server/migrations/datasets/002_transaction_targets.sql)
renamed `datasetRid` to `targetRid` in pending dataset update events.

## Roles and row-level security

The server uses a shared pool for workspace queries. A repository operation runs under `quarry_user`
for users and delegates or `quarry_service` for service work. The
[principal scope](../../platform/kernel/db/transactional/principal-scope.ts) sets transaction-local
identity, delegation and scope, and restores them on return. See [policy evaluation](gatekeeper-and-rls.md)
and [service transactions](service-transactions.md) for cross-application calls.

The [tabular index](../../applications/ontology-storage/microservice/migrations/tabular_index) has a separate
pool and transaction context. A generation job receives a temporary database login for its load.
The workspace stores which generation is live. See [Holocron](holocron.md).
