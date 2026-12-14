# Where files move

Quarry stores file contents in an S3-compatible bucket. PostgreSQL records the changes that make those
files part of a [version](catalog.md). The [Lake client](../../platform/kernel/infra/lake.ts) uses
`S3_ENDPOINT` from the server. URLs signed for jobs use `STORAGE_ENDPOINT`, the address the pod can reach.
The host participates in the signature, so configure it before signing.

## Write paths

| Writer | Transfer | Publication |
| --- | --- | --- |
| Dataset upload | The API streams the incoming file through [Catalog writes](../../platform/kernel/services/Catalog/services/transaction/write.service.ts) to Lake | [Datasets](datasets.md) computes the view and commits the file and event |
| Mediaset upload | The server detects each file's format and stages the batch | [Mediasets](mediasets.md) publishes the file changes and item records together |
| Sync or Python transform | The pod asks for a signed PUT URL over stdio, uploads directly and reports the completed file | [Dataset output middleware](../../applications/datasets/microservice/src/services/transaction/datasets-output.middleware.ts) commits all outputs on a successful exit |
| Holocron edits | The server converts the queued edits to Parquet with DuckDB | The edits dataset becomes an input to the [merge](holocron.md) |

[Storage keys](../../libraries/shared/domain/Catalog/index.ts) use
`<targetRid>/<transactionRid>/<filename>`. A new transaction has its own prefix. A later write to
the same logical path leaves earlier bytes readable. An S3 upload alone does not advance the head.

## Read paths

- The [version reader](../../applications/datasets/microservice/src/storage/version-reader.ts) uses the
  files and schema for the requested sequence. [DuckDB](../../platform/kernel/infra/duckdb.ts) loads
  `httpfs` and configures a bucket-scoped S3 secret for server-side queries.
- A [workspace build](../../applications/code-workspace/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
  gets signed URLs for the input versions pinned when Forge claimed the job. A preview uses samples
  through the dataset API instead.
- The [media item service](../../applications/mediasets/microservice/src/services/item/item.service.ts)
  resolves the original by item RID. Thumbnails are derived separately.

To diagnose a missing file, start with the target RID, branch and sequence. Resolve the file's logical
path to its originating transaction and key. For failures confined to pods, check the endpoint and
network from the cluster. A server preview and a pod read use different addresses.
