# Audit and recent resources

Quarry records access in `audit.access_event`. [Audit.AccessEvent](../../libraries/shared/domain/Audit/AccessEvent.ts)
includes the user, time, resource RID, type and name, action, optional delegation, application ID for opens
and operation-specific detail. A resource RID is retained as text so the record can survive resource removal.

## 1. What a record represents

An `open` is a visit in a particular application. A `read` can represent a sample, preview or credential
use. `download`, `reveal`, `modify` and `denied` distinguish other effects. The
[database migrations](../../platform/server/migrations/audit) define the allowed values and write triggers.

## 2. How records arrive

- Database triggers record covered modifications in the transaction changing the row. The
  [Catalog trigger](../../platform/server/migrations/audit/003_catalog_target.sql) uses the committed
  transaction's target RID.
- [AuditRepository](../../platform/kernel/services/Audit/audit.repository.ts) queues application records
  through the [durable outbox](durable-queues.md). The server stores each message by event ID, resolves
  the resource name at storage time and acknowledges the message. Redelivery of that ID does not insert
  a duplicate.
- The [audit decorator](../../platform/kernel/services/Audit/audit.decorator.ts) records successful
  operations such as previews and credential reveals. Sensitive values do not belong in event detail.
- [AuditService.recordDenied](../../platform/kernel/services/Audit/audit.service.ts) uses an independent
  transaction so a refused operation can roll back while its denial is retained.

## 3. Reading the log

[Audit routes](../../platform/server/src/services/Audit/controllers/http.controller.ts) expose
`GET /api/audit/events` to workspace administrators. `GET /api/audit/recents` returns the calling user's
latest open per resource in the requested application, joined against currently live, visible resources.
A queued open can take time to appear.

## 4. Opening a resource

For example, the [dataset route](../../platform/frontend/src/apps/datasets/routes/$rid.tsx) prefetches
plain metadata on preload. Entering calls [DatasetsSDK](../../platform/frontend/src/SDKs/DatasetsSDK/actions/dataset.ts)
to open the resource. The server records the open and returns the dataset and latest version. The action
seeds both queries and invalidates recents. A history selection or background refresh reads data without
creating another app visit.

MCP metadata lookups do not record page visits. Dataset and mediaset version reads retain their
`read` events. `quarry_workspace_open` records the workspace visit under `mcp` and starts or resumes
the member's IDE session.
