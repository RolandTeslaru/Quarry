# Data Connection

[Data Connection](../../applications/data-connection/microservice/src) connects systems to Quarry.
A source holds connection settings and a credential reference. Its syncs select data to copy into
datasets. [Forge](forge.md) runs them. The source page's run history is a view of builds for the output.

## 1. Run a sync

1. Save a matching credential in [Keychain](keychain.md). Choose **New → Source** in a project.
2. Select the connector and configure the source. Test it from the cluster. A database on the browser's
   machine may need a different hostname from the pod.
3. Browse the source or create a sync directly. Select what to copy and choose the output folder and name.
4. Run the sync. Open the output dataset to inspect its current files, version history and schema.
   For repeat execution use a [Forge schedule](schedules.md#8-syncs).

## 2. Model

| [Definitions](../../libraries/integrations/definitions.ts) | What a sync reads |
| --- | --- |
| PostgreSQL, MySQL, SQL Server, ClickHouse | A table or SQL query |
| MongoDB | Documents from a collection, with an optional filter |
| Amazon S3 and compatible stores, Azure Blob Storage, Google Cloud Storage | Files under a prefix, optionally filtered by pattern |

For a file sync, select one supported format per dataset. Use a pattern such as `*.csv` to narrow
a mixed folder. [The file reader](../../repository-templates/data-connectors/s3/src/connector/s3.py)
rejects unsupported extensions and empty selections. [Dataset publication](../../applications/datasets/microservice/src/services/view/view.service.ts)
requires matching formats across the batch. JSON includes `.json`, `.jsonl` and `.ndjson`.

A sync belongs to its source. Its output can live in another project.
`data_connection.source` and `data_connection.sync` hold configuration. The output has its own RID,
access grants and [version history](datasets.md).

## 3. Connector templates

A TypeScript definition supplies the credential, source and sync schemas that drive validation and
forms. The [Python template](../../repository-templates/data-connectors) supplies the probe and transform.
The [job specification](../../applications/data-connection/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
renders the template and sync module for the pod. It loads the template by source definition ID at run
time. The version recorded on the recipe does not pin a separate historical copy. See [adding a connector](connectors.md).

## 4. Creating a source

[SourceService](../../applications/data-connection/microservice/src/services/source/source.service.ts)
validates settings and the credential template, checks the destination and creates the source with the
grants needed by Data Connection's account. Creating a source stores configuration. Testing the
connection is a separate request.

## 5. Syncs

[SyncService.create](../../applications/data-connection/microservice/src/services/sync/sync.service.ts)
requires write access on the source and the selected destination. It creates an empty dataset, inserts the sync and republishes
the source's enabled recipes in one transaction. Deleting a sync removes its recipe on republication
and leaves the dataset and its existing versions in place.

**Run** starts a forced, manual build targeting the output dataset. The
[runner](../../applications/data-connection/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
gets the job connection, runs the rendered transform and uses Datasets' output middleware. A successful
write commits a new dataset version. Check the build's job for execution errors.

## 6. Probes

[Test, Explore, file browsing and table preview](../../applications/data-connection/microservice/src/services/probe/probe.service.ts)
require read access to the source. The server reuses a [Kubes environment](kubes.md) by connector ID
and template version. It supplies the particular source and arguments to the probe over stdin.
The [probe protocol](../../libraries/quarry-python/src/quarry/data_connection/run.py) returns the result
to the waiting request. A probe does not create an output dataset or start a Forge build.

## 7. Snapshot, append and state

The [publisher](../../applications/data-connection/microservice/src/services/publisher/publisher.service.ts)
sets `transaction.type` to `snapshot` for every enabled sync. SQL definitions expose incremental
configuration and some Python readers implement bounded queries. The generated sync currently calls
the reader without a previous cursor or upper bound. The job does not advance an incremental cursor.
Plan for a full replacement on each run. Dataset file uploads separately support append.

## 8. Permissions

Connecting a credential requires read access to that credential. Probes use the service account's
access to the stored credential. A sync recipe requests write access to its source. The
[job connection](../../applications/data-connection/microservice/src/data-connection.service.ts) resolves
the source for the running job and decrypts the credential for that invocation.

## 9. Schedules

The sync form stores a nullable schedule string. Saving that string does not create a Forge schedule.
Use **Forge → Schedules** and target the sync's dataset with **Build even if up to date** enabled.
This forces a read even when the last build has no changed Quarry inputs.
