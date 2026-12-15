# Datasets

A [dataset](../../libraries/shared/domain/Dataset/Dataset.ts) is a Library resource with a sequence
on `main`. A [dataset version](../../libraries/shared/domain/Dataset/Version.ts) combines a
[Catalog file set](catalog.md) with a nullable tabular schema. A dataset without a schema still has
files, history and provenance.

## What the viewer shows

[Dataset Viewer](../../platform/frontend/src/apps/datasets/components/DatasetApp.tsx) opens the latest
version. Pick a committed transaction in History to inspect an earlier one. A table preview uses that
version's schema. The Columns panel can request null counts and approximate distinct counts for the
current dataset.

**Historical raw files.** The list reflects the selected sequence, but the
[individual file preview](../../platform/frontend/src/SDKs/DatasetsSDK/ui/DatasetPreview.tsx) requests
only the dataset RID and path. The server resolves that path against the latest version. A replaced
path can show newer contents and a removed path can be missing. Schema changes also target the head.

The [MCP tools](../../ARCHITECTURE.md#library-and-datasets-over-mcp) take a dataset RID directly.
Pass `sequence` on each table preview, file listing, file preview or statistics call to select a version.
Omitting it reads the latest version. Uploads and schema changes target the current head.

| Operation | Behavior |
| --- | --- |
| Create from file | Create the resource and upload the first snapshot. The filename stem supplies the default name. |
| Upload a snapshot | Replace the file set for the new version. Earlier versions remain readable. |
| Append | Add a file with a new name and matching format. Existing columns must remain compatible. |
| Apply or edit a schema | Check the proposed schema against the files, then store a view at the current sequence. |
| Remove a schema | Store a view with a null schema at the current sequence so the viewer presents raw files. |

## How a schema is selected

[ViewService](../../applications/datasets/microservice/src/services/view/view.service.ts) distinguishes
a view detected from files from one applied by a person. With no previous view, Parquet and a user's CSV
upload get a detected schema. JSON and a CSV copied as a raw file start without one. A deliberately
removed schema stays removed until a view is applied again.

The [view repository](../../applications/datasets/microservice/src/services/view/view.repository.ts)
selects the most recent view at or before the requested sequence, breaking ties by the time the view
was set. Applying two schemas to version 7 keeps version 7 as the head. The later schema wins there,
and version 6 retains its earlier interpretation. The viewer uses Parquet's embedded schema and disables
manual editing and removal for Parquet.

## Publication

[DatasetService.commitMany](../../applications/datasets/microservice/src/dataset.service.ts) reads the
pending changes and computes new views before the final database transaction. Within that transaction
it commits the Catalog changes, inserts detected views and publishes
[DatasetUpdated](../../libraries/shared/domain/Dataset/durable-event.ts) for each committed transaction.
The event ID is the transaction RID. The wire topic remains `catalog:dataset:updated` and its payload
contains `transaction.targetRid`. Applying a schema alone does not run that file commit path.

## API entry points

The [HTTP controller](../../applications/datasets/microservice/src/controllers/http.controller.ts) and
[shared client](../../libraries/shared/domain/Dataset/api.ts) use `/api/catalog/datasets`.

- `POST /upload` creates from a file. `POST /:rid/upload` writes another version.
- `POST /:rid/open` returns the resource and latest version and records the visit. `GET /:rid` reads metadata.
- `GET /:rid/history` and `GET /:rid/versions/:sequence` expose history and a resolved version.
- `GET /:rid/preview` reads rows. `POST /:rid/preview` tries a proposed schema. `GET /:rid/files/preview`
  reads an individual file. `GET /:rid/sample` supplies samples for Code Workspaces.
- `GET /:rid/schema/detected`, `PUT /:rid/schema` and `DELETE /:rid/schema` manage interpretation.
  `GET /:rid/column-stats` computes column statistics.

See [view cases](../../applications/datasets/microservice/test/datasets/views.test.ts) and
[raw file cases](../../applications/datasets/microservice/test/datasets/raw-files.test.ts).
