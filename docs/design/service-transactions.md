# Service transactions

See the [kernel transaction implementation](../../platform/kernel/db/transactional) for propagation,
principal switching and callback behavior. The examples below describe the intended service boundary.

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

## Files and external operations

[Mediaset uploads](../../applications/mediasets/microservice/src/mediaset.service.ts) stage bytes outside
the final PostgreSQL transaction. Registering file changes, advancing the head and creating media items
share a commit. [Dataset commits](../../applications/datasets/microservice/src/dataset.service.ts)
compute tabular views before committing changes, views and durable events together.

A long-lived [Catalog transaction](catalog.md) represents an open file change, independently of these
short database transactions. A rollback of a database transaction cannot undo an upload to object storage.

## Relevant checks

- [Transaction callbacks](../../platform/server/test/infra/transaction.test.ts) and
  [principal switching](../../applications/datasets/microservice/test/datasets/roles.test.ts)
- [Schedule firing](../../applications/forge/microservice/test/forge/schedule-firing.test.ts)
- [Data Connection](../../applications/data-connection/microservice/test/data-connection)

Review [test isolation](testing.md#isolation) before running integration suites.
