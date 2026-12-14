# Reference implementations

Start with the closest working example. Follow the caller into the implementation
and verify the lines before citing them. Each example illustrates one decision.

## Quarry

- [Catalog transaction provenance](../../libraries/shared/domain/Catalog/Transaction.ts)
  and [media items](../../libraries/shared/domain/Mediaset/Item.ts) show how named
  schema variants, inferred types and branded RIDs compose.
- [Sync creation](../../applications/data-connection/microservice/src/services/sync/sync.service.ts)
  joins dataset creation and recipe publication. [Service transactions](../design/service-transactions.md)
  explains why a scheduled build needs a savepoint.
- [Mediaset uploads](../../applications/mediasets/microservice/src/mediaset.service.ts)
  and [Catalog writes](../../platform/kernel/services/Catalog/services/transaction/write.service.ts)
  separate file storage from atomic publication.
- [Data Connection actions](../../platform/frontend/src/SDKs/DataConnectionSDK/actions/index.ts)
  group operations by entity. [Viewer state](../../platform/frontend/src/SDKs/MediasetViewerSDK/sdk.ts)
  and [route search](../../platform/frontend/src/apps/mediasets/routes/$rid.tsx)
  have different lifetimes.
- [Schema map toolbar](../../platform/frontend/src/SDKs/ArchitectureSDK/ui/Toolbar/index.tsx)
  selects an explicit tuple for shallow equality.
- [Package boundaries](../../platform/server/test/architecture/package-boundaries.test.ts)
  and [repository ownership](../../platform/server/test/architecture/repositories.test.ts)
  specify the import rules. Read the assertions before proposing another check.

## PretzelGraph

Paths are relative to the supplied PretzelGraph checkout, normally
`~/Desktop/Pretzel/PretzelGraph`. Inspect the current files read-only.

- `packages/shared/domain/HumanReview.ts` builds named request variants on an existing primitive.
- `packages/backend/src/services/Vault/vault.service.ts` groups operations by concept
  and keys repository results where the caller needs lookup by ID.
- `packages/frontend/src/SDKs/LibrarySDK/sdk.ts` and
  `packages/frontend/src/SDKs/LibrarySDK/actions/index.ts` separate assembly from operations.
  Quarry expresses these groups with action classes.
- `packages/frontend/src/routes/workflow/-SDKs/ExecutionSDK/ui/Timeline/Controls.tsx`
  selects the three timeline values its controls render.

Apply the pattern that solves the same problem. For example, PretzelGraph's
`packages/backend/src/db/repository.ts` rejects nested transactions. Quarry
explicitly uses CLS propagation and savepoints. Compare how code communicates
the boundary while preserving Quarry's transaction semantics.
