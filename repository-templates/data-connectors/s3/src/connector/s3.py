"""Reading an S3 bucket, or S3-compatible storage, through boto3: one folder of it, as Explore shows it, and the files a
sync copies, each streamed straight into its dataset as it is."""

from __future__ import annotations

import fnmatch
import re
from datetime import timezone
from typing import TYPE_CHECKING, Any

import boto3
from botocore.config import Config

from quarry.data_connection import RevealedSource

# A type only: jobs have quarry.transforms from their image, and its engines aren't the connector's to install.
if TYPE_CHECKING:
    from quarry.transforms import TransformOutput

# The formats Catalog reads (Storage.File.formatOf): no other file can join a dataset.
READABLE = (".parquet", ".csv", ".json", ".jsonl", ".ndjson")

# A dataset's file names hold only these (Catalog.DatasetsOutput.File): anything else in a key's name becomes "_".
UNSAFE = re.compile(r"[^A-Za-z0-9._-]")

# The most one folder's listing shows: one page of S3's.
FOLDER_ENTRIES = 1000



# Lists one file: proves the keys, the bucket and the endpoint at once.
def check_connection(source: RevealedSource) -> None:
    get_client(source).list_objects_v2(Bucket=source.config["bucket"], MaxKeys=1)



# One level of a folder (DataConnection.Source.Folder): its subfolders, and its files with their size and date.
def list_folder(source: RevealedSource, prefix: str) -> dict[str, Any]:
    page = get_client(source).list_objects_v2(
        Bucket=source.config["bucket"],
        Prefix=prefix,
        Delimiter="/",
        MaxKeys=FOLDER_ENTRIES,
    )

    folders = [folder["Prefix"] for folder in page.get("CommonPrefixes", [])]

    # A key ending in "/" is a folder's marker, as consoles create them: not a file.
    files = [
        {
            "key":          item["Key"],
            "bytes":        item["Size"],
            "lastModified": item["LastModified"].astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for item in page.get("Contents", [])
        if not item["Key"].endswith("/")
    ]

    return {"prefix": prefix, "folders": folders, "files": files, "truncated": page["IsTruncated"]}



# Every file under the sync's folder, at any depth, whose path under it matches its pattern (a glob, whose * crosses
# folders), streamed into the output one by one. A file no dataset can hold fails the run, naming it.
def copy(source: RevealedSource, config: dict[str, Any], out: TransformOutput) -> None:
    client  = get_client(source)
    bucket  = source.config["bucket"]
    prefix  = config["prefix"]
    pattern = config.get("pattern")
    copied  = 0

    pages = client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix)
    items = (item for page in pages for item in page.get("Contents", []))

    for item in items:
        key  = item["Key"]
        path = key[len(prefix):]

        if key.endswith("/") or (pattern and not fnmatch.fnmatchcase(path, pattern)):
            continue

        if not key.lower().endswith(READABLE):
            raise ValueError(f"{key} isn't a file a dataset holds (.parquet, .csv, .json): narrow the folder or the pattern")

        body = client.get_object(Bucket=bucket, Key=key)["Body"]
        name = UNSAFE.sub("_", key.rsplit("/", 1)[-1])

        out.write_file(name, body, item["Size"])
        copied += 1

    if copied == 0:
        raise ValueError(f"Nothing to copy: no file under {prefix or 'the bucket'} matches {pattern or '*'}")



# The source's bucket: on AWS, or on the storage at its endpoint, with the credential's keys.
def get_client(source: RevealedSource) -> Any:
    config = source.config
    login  = source.credential
    style  = "path" if config["pathStyle"] else "virtual"

    return boto3.client(
        "s3",
        region_name=config["region"],
        endpoint_url=config.get("endpoint"),
        aws_access_key_id=login["accessKeyId"],
        aws_secret_access_key=login["secretAccessKey"],
        config=Config(s3={"addressing_style": style}),
    )
