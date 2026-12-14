# Catalog and resource versions

[Catalog](../../platform/kernel/services/Catalog) is a kernel service shared by [Datasets](datasets.md)
and [Mediasets](mediasets.md). It answers one question for either resource. Which files belong to
this version on this branch? The resource's application decides what the files mean.

## 1. Model

| Concept | Stored as | Meaning |
| --- | --- | --- |
| Head | `catalog.head` | Latest committed sequence for a target RID and branch. Zero means no commits. |
| Transaction | `catalog.transaction` | A proposed change with a target, branch, provenance and lifecycle |
| File change | `catalog.transaction_change` | One logical path added or removed by a transaction |
| Version | [Catalog.Version](../../libraries/shared/domain/Catalog/Version.ts) | The file set reconstructed at a sequence |

A [transaction RID](../../libraries/shared/domain/Catalog/Transaction.ts) exists as soon as the writer opens
the transaction. A sequence belongs only to a successful commit. A transaction can remain open across
many requests. Its lifetime is independent of the short PostgreSQL transactions used to register
files or publish a version.

## 2. Ownership

`CatalogService` creates and deletes heads and exposes [transactions](../../platform/kernel/services/Catalog/services/transaction/transaction.service.ts).
The transaction service exposes [writes](../../platform/kernel/services/Catalog/services/transaction/write.service.ts).
Other applications use the owning application for domain operations. For example, a transform goes
through Datasets to commit its outputs so that views and dataset events accompany the file changes.

The common identifier is `targetRid` in TypeScript and `target_rid` in SQL. Dataset-specific tables
still use `dataset_rid`. Dataset RIDs retain their `ri.catalog.main.dataset.…` prefix and the API
retains `/api/catalog/datasets`.

## 3. The write protocol

1. A direct upload opens a transaction with explicit provenance. Forge output middleware opens a batch
   of leased transactions with the job's provenance. It renews those leases during execution.
2. The writer transfers bytes to [object storage](catalog-storage.md). Registering a change associates
   the logical path with the physical key, format and byte count. Open transactions do not change reads.
3. [Commit](../../platform/kernel/services/Catalog/services/transaction/transaction.repository.ts) locks the
   open transactions, advances each targeted head and assigns each transaction its resulting sequence.
   If a requested member cannot commit, the database transaction rolls back the batch.
4. Aborting changes only open transactions. It neither rewinds a head nor deletes an earlier version.

The [Catalog sweep](../../platform/kernel/services/Catalog/catalog.service.ts) aborts abandoned work
and removes storage prefixes for recently aborted transactions. Purging a whole resource is separate
and belongs to its [purge handler](purge.md).

## 4. Reading a version

`getVersionFiles` resolves the requested sequence or the current head. Sequence zero has no files.
Only commits advance the head, so a sequence beyond the head returns a 404.
The reader finds the latest snapshot at or before that sequence and replays committed changes from
there, in sequence order. An add replaces the entry at its logical path. A remove drops it.

| Write mode | Effect |
| --- | --- |
| Snapshot | Start the new version from this transaction's files alone |
| Append | Add new paths. Registration rejects a path already in the current version. |
| Update | Keep other paths and replace or add the supplied ones |

The contract also represents deletions. The upload forms expose only the modes each application supports.
A resolved file retains its originating transaction RID. A file carried through multiple appends still
points to its original bytes.

For concrete cases see [transaction batches](../../applications/datasets/microservice/test/datasets/transaction-batches.test.ts)
and [job outputs](../../applications/datasets/microservice/test/datasets/job-outputs.test.ts).
