"""Reading a Google Cloud Storage bucket through google-cloud-storage: one folder of it, as Explore shows it, and the
files a sync copies, each streamed straight into its dataset as it is."""

from __future__ import annotations

import fnmatch
import json
import re
from datetime import timezone
from typing import TYPE_CHECKING, Any

from google.cloud import storage
from google.oauth2 import service_account

from quarry.data_connection import RevealedSource

# A type only: jobs have quarry.transforms from their image, and its engines aren't the connector's to install.
if TYPE_CHECKING:
    from quarry.transforms import TransformOutput

# The formats Catalog reads (Storage.File.formatOf): no other file can join a dataset.
READABLE = (".parquet", ".csv", ".json", ".jsonl", ".ndjson")

# A dataset's file names hold only these (Catalog.DatasetsOutput.File): anything else in an object's name becomes "_".
UNSAFE = re.compile(r"[^A-Za-z0-9._-]")

# The most one folder's listing shows.
FOLDER_ENTRIES = 1000



# Lists one object: proves the key and the bucket at once, with no more than an object viewer may do.
def check_connection(source: RevealedSource) -> None:
    list(get_bucket(source).list_blobs(max_results=1))



# One level of a folder (DataConnection.Source.Folder): its subfolders, and its files with their size and date.
def list_folder(source: RevealedSource, prefix: str) -> dict[str, Any]:
    blobs = get_bucket(source).list_blobs(prefix=prefix, delimiter="/", max_results=FOLDER_ENTRIES)

    # The subfolders fill in as the listing is read.
    items   = list(blobs)
    folders = sorted(blobs.prefixes)

    # A name ending in "/" is a folder's marker, as the console creates them: not a file.
    files = [
        {
            "key":          item.name,
            "bytes":        item.size,
            "lastModified": item.updated.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for item in items
        if not item.name.endswith("/")
    ]

    return {"prefix": prefix, "folders": folders, "files": files, "truncated": blobs.next_page_token is not None}



# Every object under the sync's folder, at any depth, whose path under it matches its pattern (a glob, whose * crosses
# folders), streamed into the output one by one. A file no dataset can hold fails the run, naming it.
def copy(source: RevealedSource, config: dict[str, Any], out: TransformOutput) -> None:
    bucket  = get_bucket(source)
    prefix  = config["prefix"]
    pattern = config.get("pattern")
    copied  = 0

    for blob in bucket.list_blobs(prefix=prefix):
        key  = blob.name
        path = key[len(prefix):]

        if key.endswith("/") or (pattern and not fnmatch.fnmatchcase(path, pattern)):
            continue

        if not key.lower().endswith(READABLE):
            raise ValueError(f"{key} isn't a file a dataset holds (.parquet, .csv, .json): narrow the folder or the pattern")

        name = UNSAFE.sub("_", key.rsplit("/", 1)[-1])

        with blob.open("rb") as body:
            out.write_file(name, body, blob.size)

        copied += 1

    if copied == 0:
        raise ValueError(f"Nothing to copy: no file under {prefix or 'the bucket'} matches {pattern or '*'}")



# The source's bucket, as the credential's service account.
def get_bucket(source: RevealedSource) -> storage.Bucket:
    key         = json.loads(source.credential["serviceAccountKey"])
    credentials = service_account.Credentials.from_service_account_info(key)
    client      = storage.Client(project=key["project_id"], credentials=credentials)

    return client.bucket(source.config["bucket"])
