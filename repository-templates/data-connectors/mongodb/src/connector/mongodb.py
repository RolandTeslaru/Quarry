"""Reading a MongoDB database through PyMongo: its collections, a sample of one, and the documents a sync copies, as JSON
Lines files streamed into its dataset."""

from __future__ import annotations

import json
import re
import tempfile
from datetime import datetime
from itertools import batched
from typing import TYPE_CHECKING, Any

import pyarrow as pa
from bson import Decimal128, json_util
from pymongo import MongoClient

from quarry.data_connection import RevealedSource

# A type only: jobs have quarry.transforms from their image, and its engines aren't the connector's to install.
if TYPE_CHECKING:
    from quarry.transforms import TransformOutput

# Documents one file holds: the most a sync writes to disk before uploading it.
DOCUMENTS_PER_FILE = 100_000

# A dataset's file names hold only these (Catalog.DatasetsOutput.File): anything else in a collection's name becomes "_".
UNSAFE = re.compile(r"[^A-Za-z0-9._-]")

# How long to look for a server before failing: a wrong address fails Test in seconds, not PyMongo's half minute.
SERVER_SELECTION_MS = 10_000



# Pings the database as the credential's user: proves the connection string, the login and the network at once.
def check_connection(source: RevealedSource) -> None:
    with get_client(source) as client:
        client[source.config["database"]].command("ping")



# Explore's list: the database's collections, as the table tree shows them, the database as their schema.
def list_tables(source: RevealedSource) -> list[dict[str, str]]:
    database = source.config["database"]

    with get_client(source) as client:
        names = client[database].list_collection_names()

    return [{"schema": database, "name": name} for name in sorted(names)]



# A collection's first documents as a table: a column per top-level field, in the order they first appear, every value
# as text (nested ones as JSON), since documents needn't agree on their fields or types.
def read_sample(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    with get_client(source) as client:
        documents = list(client[source.config["database"]][table].find(limit=limit))

    fields = list(dict.fromkeys(field for document in documents for field in document))

    columns = {
        field: pa.array([to_text(document.get(field)) for document in documents], pa.string())
        for field in fields
    }

    return pa.table(columns)



# Every document of the sync's collection matching its filter, as they are: JSON Lines files of DOCUMENTS_PER_FILE
# documents each (orders-0.jsonl, orders-1.jsonl, …), each written to disk, then streamed into the output.
def copy(source: RevealedSource, config: dict[str, Any], out: TransformOutput) -> None:
    collection = config["table"]
    query      = json_util.loads(config["filter"]) if config.get("filter") else {}
    name       = UNSAFE.sub("_", collection)
    written    = 0

    with get_client(source) as client:
        documents = client[source.config["database"]][collection].find(query)

        for index, batch in enumerate(batched(documents, DOCUMENTS_PER_FILE)):
            with tempfile.TemporaryFile() as file:
                for document in batch:
                    file.write(json.dumps(document, default=encode).encode() + b"\n")

                size = file.tell()
                file.seek(0)

                out.write_file(f"{name}-{index}.jsonl", file, size)

            written += 1

    if written == 0:
        raise ValueError(f"Nothing to copy: no document in {collection} matches {config.get('filter') or '{}'}")



# JSON for what BSON has and JSON hasn't: dates as ISO 8601, decimals as their digits, anything else (an ObjectId) as
# its text.
def encode(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()

    if isinstance(value, Decimal128):
        return str(value.to_decimal())

    return str(value)



# A value as Preview shows it: text as it is, JSON's own values and nested ones as JSON, the rest (an ObjectId, a
# date) as encode writes them.
def to_text(value: Any) -> str | None:
    if value is None or isinstance(value, str):
        return value

    if isinstance(value, (dict, list, bool, int, float)):
        return json.dumps(value, default=encode)

    return encode(value)



# The source's database server, as the credential's connection string says. Dates come back in UTC, marked so.
def get_client(source: RevealedSource) -> MongoClient:
    return MongoClient(
        source.credential["connectionString"],
        tz_aware=True,
        serverSelectionTimeoutMS=SERVER_SELECTION_MS,
    )
