# Service transactions

**Status at `6b606ed`.** The kernel migration, Data Connection pass and Forge schedule firing are in place.
The next pass covers 16 service methods in Architecture, Constellation, Object Explorer and Lineage Explorer.
Integration verification of the latest changes is still pending.

## Choosing the boundary

A service method owns the database work that must succeed or fail together. Default to NestJS CLS
`@Transactional()` on methods that call a repository, including reads and thin wrappers, and on methods
that coordinate database work through other services. Keep access gates above the transaction.

For example, [`SyncService.create`](../../applications/data-connection/microservice/src/services/sync/sync.service.ts)
checks write access to the source before opening the transaction. Creating the output dataset, inserting
the sync and publishing the source's recipes share one commit. A failed publication leaves no orphaned
dataset. Deleting a sync republishes the recipes in the same transaction and keeps the dataset.

Repositories retain both decorators, in this order.

```ts
@Transactional()
@Repository.Operation({ accepts: ['user', 'delegate'] })
```

- NestJS CLS selects the transaction. Default propagation joins the current transaction on that
  connection, including across applications, or opens one for a standalone call.
- [`Repository.Operation`](../../platform/kernel/db/transactional/repository.ts) applies the principal
  passed as the first argument. Omit the options to accept all principal kinds. `accepts` restricts the
  caller's identity and never elevates it. Put `@EnsureResource` below both decorators.
- PostgreSQL shares the acting role and session settings across the connection. Await calls sequentially.
  The [principal scope](../../platform/kernel/db/transactional/principal-scope.ts) restores the caller's
  identity after a switch. Two users can share `quarry_user` and still have different RIDs and scopes.

See [the backend conventions](../../AGENTS.md#10-preserve-quarrys-backend-boundaries) and
[database roles and RLS](database.md) for the platform rules.

## When the default changes

| Requirement | Quarry example | Propagation |
| --- | --- | --- |
| Commit all writes together | Source creation and the grants for Data Connection's internal account | `Required` |
| Refuse to run without the caller's transaction | [Outbox](../../platform/kernel/infra/durable/outbox/outbox.repository.ts) add, publish and acknowledge | `Mandatory` |
| Preserve a record when the caller rolls back | [Audit](../../platform/kernel/services/Audit/audit.service.ts) records a denied operation | `RequiresNew` |
| Roll back an attempt and let the caller record its failure | Forge starts a scheduled build | `Nested` |

### Why Forge uses one savepoint

[`ScheduleService.fire`](../../applications/forge/microservice/src/services/schedule/schedule.service.ts)
owns the outer transaction. [`ForgeService.startBuild`](../../applications/forge/microservice/src/forge.service.ts)
uses `Propagation.Nested`. The savepoint covers the whole attempt, including reading the build back.
`ForgeRepository.initializeBuild` joins it. A standalone `startBuild` opens a normal transaction.

- If an output is locked or the final read fails, the attempt rolls back. The schedule can still record
  a failed firing under its service principal.
- If recording the firing fails, the outer rollback removes the build, jobs, locks and outbox messages.
- A successful firing commits the build and its schedule record together. Relay and realtime announcements
  wait for that commit.

[`TransactionCallbacks`](../../platform/kernel/db/transactional/callbacks.ts) keeps registrations local to
each savepoint. Releasing it merges them into the parent by phase and key. Rolling it back discards its
commit callbacks, runs its rollback callbacks in reverse order, then runs completion callbacks. Parent
registrations survive. All three hooks take an explicit principal and run outside the completed scope.

## Remaining work

The inventory at `6b606ed` found **174 methods in 32 service classes** with direct calls to injected
repositories and no method-level `@Transactional`. This is a review count. It includes deliberate
exceptions such as denial auditing and excludes indirect calls and functions stored in class fields.

| Pass | Area | Methods | Review first |
| --- | --- | ---: | --- |
| 1 | [Architecture](../../applications/architecture/microservice/src/services/schema-map/schema-map.service.ts) | 1 | `SchemaMapService.get` |
| 1 | [Constellation](../../applications/constellation/microservice/src/constellation.service.ts) | 5 | `create`, `list`, `get`, `open`, `purge` |
| 1 | [Object Explorer](../../applications/object-explorer/microservice/src/object-explorer.service.ts) | 5 | `create`, `list`, `get`, `open`, `purge` |
| 1 | [Lineage Explorer](../../applications/lineage-explorer/microservice/src/services/exploration/exploration.service.ts) | 5 | `create`, `list`, `open`, `save`, `purge`. Check the graph read after opening and the readback after saving. |
| 2 | Platform kernel | 48 | Library, Lineage, Identity, Keychain, Gatekeeper and Audit. Preserve independent denials and [purge recovery](purge.md). |
| 3 | Catalog | 28 | `ViewService.insertAtHead`. Also review `DatasetService.getOrCreateByReference` for folder and dataset creation through indirect calls. Keep storage and DuckDB work outside long transactions. |
| 3 | Forge | 25 | `RecipeService.removePublisher` should remove lineage and recipe pointers together. Review `updateJobOutcome` for failure cancellation and announcement order. |
| 4 | Code Workspace | 13 | Separate Git, Kubernetes and worker execution from database writes. |
| 4 | Ontology and Holocron | 44 | Review `PipelineService.start` for build creation and indexing status. The tabular index has a separate connection. Retire old generations only after the main database commits. |

## Verification still due

The earlier migration passed 178 focused tests before the repository decorator rename, savepoint handling
and final Data Connection changes. The later changes were typechecked. The Forge test project still has
three pre-existing diagnostics in `output-files.test.ts` involving `ForgeHarness.view` and two callback parameters.

When integration testing resumes, use [isolated test resources](testing.md#isolation) and start with
these suites. The harness recreates its databases, so run workspaces sequentially when sharing resources.

1. [Transaction callbacks](../../platform/server/test/infra/transaction.test.ts) and
   [principal switching](../../applications/catalog/microservice/test/catalog/roles.test.ts).
2. [Schedule firing](../../applications/forge/microservice/test/forge/schedule-firing.test.ts), especially
   a failed readback after insertion and a failed firing record after a successful attempt.
3. [Data Connection](../../applications/data-connection/microservice/test/data-connection/) permissions,
   sources, credentials, syncs and purge. Verify that publication failures roll back sync creation and deletion.
