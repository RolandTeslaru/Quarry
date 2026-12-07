"""Reading an Azure Blob Storage container through azure-storage-blob: one folder of it, as Explore shows it, and the
files a sync copies, each streamed straight into its dataset as it is."""

from __future__ import annotations

import fnmatch
import re
from datetime import timezone
from typing import TYPE_CHECKING, Any

from azure.storage.blob import BlobPrefix, ContainerClient

from quarry.data_connection import RevealedSource

# A type only: jobs have quarry.transforms from their image, and its engines aren't the connector's to install.
if TYPE_CHECKING:
    from quarry.transforms import TransformOutput

# The formats Catalog reads (Storage.File.formatOf): no other file can join a dataset.
READABLE = (".parquet", ".csv", ".json", ".jsonl", ".ndjson")

# A dataset's file names hold only these (Catalog.DatasetsOutput.File): anything else in a blob's name becomes "_".
UNSAFE = re.compile(r"[^A-Za-z0-9._-]")

# The most one folder's listing shows: one page of Azure's.
FOLDER_ENTRIES = 1000



# Reads the container's properties: proves the key, the account and the container at once.
def check_connection(source: RevealedSource) -> None:
    get_container(source).get_container_properties()



# One level of a folder (DataConnection.Source.Folder): its subfolders, and its files with their size and date.
def list_folder(source: RevealedSource, prefix: str) -> dict[str, Any]:
    pages = get_container(source).walk_blobs(
        name_starts_with=prefix,
        delimiter="/",
        results_per_page=FOLDER_ENTRIES,
    ).by_page()

    items = list(next(pages))

    folders = [item.name for item in items if isinstance(item, BlobPrefix)]

    # A name ending in "/" is a folder's marker, as tools create them: not a file.
    files = [
        {
            "key":          item.name,
            "bytes":        item.size,
            "lastModified": item.last_modified.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for item in items
        if not isinstance(item, BlobPrefix) and not item.name.endswith("/")
    ]

    return {"prefix": prefix, "folders": folders, "files": files, "truncated": pages.continuation_token is not None}



# Every blob under the sync's folder, at any depth, whose path under it matches its pattern (a glob, whose * crosses
# folders), streamed into the output one by one. A file no dataset can hold fails the run, naming it.
def copy(source: RevealedSource, config: dict[str, Any], out: TransformOutput) -> None:
    container = get_container(source)
    prefix    = config["prefix"]
    pattern   = config.get("pattern")
    copied    = 0

    for blob in container.list_blobs(name_starts_with=prefix):
        key  = blob.name
        path = key[len(prefix):]

        if key.endswith("/") or (pattern and not fnmatch.fnmatchcase(path, pattern)):
            continue

        if not key.lower().endswith(READABLE):
            raise ValueError(f"{key} isn't a file a dataset holds (.parquet, .csv, .json): narrow the folder or the pattern")

        body = container.download_blob(key)
        name = UNSAFE.sub("_", key.rsplit("/", 1)[-1])

        out.write_file(name, body, blob.size)
        copied += 1

    if copied == 0:
        raise ValueError(f"Nothing to copy: no file under {prefix or 'the container'} matches {pattern or '*'}")



# The source's container: on Azure, or on the emulator at its endpoint, with the credential's account key.
def get_container(source: RevealedSource) -> ContainerClient:
    config  = source.config
    account = config["account"]
    url     = config.get("endpoint") or f"https://{account}.blob.core.windows.net"

    return ContainerClient(
        account_url=url,
        container_name=config["container"],
        credential={"account_name": account, "account_key": source.credential["accountKey"]},
    )
