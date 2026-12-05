"""Reading a PostgreSQL source through ADBC: a table, or the result of a query, as typed Arrow batches, streamed."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterator
from urllib.parse import quote, urlencode

import adbc_driver_postgresql.dbapi as adbc
import polars as pl
import pyarrow as pa

from quarry.data_connection import RevealedSource

# A uuid's 32 hex digits, as 8-4-4-4-12.
UUID_PARTS = [(0, 8), (8, 4), (12, 4), (16, 4), (20, 12)]

# The widest decimal a plain Arrow decimal holds; wider numerics are kept as text.
MAX_DECIMAL_PRECISION = 38

# Explore's list: every schema but Postgres's own (pg_catalog, pg_toast, …, information_schema).
LIST_TABLES = """
    SELECT table_schema::text AS schema, table_name::text AS name
    FROM information_schema.tables
    WHERE table_schema <> 'information_schema' AND table_schema NOT LIKE 'pg\\_%'
    ORDER BY table_schema, table_name
"""



@dataclass(frozen=True)
class Bound:
    """How far an incremental sync's column goes now: its highest value as text (None: no rows yet), and its type, to
    cast a cursor back to it."""

    value: str | None
    type:  str



def read(
    source: RevealedSource,
    config: dict[str, Any],
    cursor: str | None = None,
    bound:  Bound | None = None,
) -> pa.RecordBatchReader:
    """What a sync's config copies, as Postgres types it: one batch in memory at a time, however big the table. With a
    bound, an incremental sync's rows only: from the cursor (none: from the start) up to the bound."""
    if bound is None:
        return stream(source, get_query(config))

    query, parameters = get_incremental_query(config, cursor, bound)

    return stream(source, query, parameters)



def get_bound(source: RevealedSource, config: dict[str, Any]) -> Bound:
    """The incremental column's highest value now: what this run reads up to, and the cursor it reports. Taken first,
    so rows written while the sync runs wait for the next run instead of being half-read."""
    column = quote_identifier(config["incrementalColumn"])
    query  = f"SELECT max({column})::text, pg_typeof(max({column}))::text FROM {get_relation(config)}"

    with connect(source) as connection, connection.cursor() as cursor:
        cursor.execute(query)
        value, type_name = cursor.fetchone()

    return Bound(value=value, type=type_name)



# The probes: Test, Explore and Preview on the source's page.
def check_connection(source: RevealedSource) -> None:
    with connect(source) as connection, connection.cursor() as cursor:
        cursor.execute("SELECT 1")



def list_tables(source: RevealedSource) -> list[dict[str, str]]:
    """The tables and views the source's user can see, without Postgres's own catalogs."""
    with connect(source) as connection, connection.cursor() as cursor:
        cursor.execute(LIST_TABLES)

        return cursor.fetch_arrow_table().to_pylist()



def read_sample(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    query = f"SELECT * FROM {get_table(schema, table)} LIMIT $1"

    return stream(source, query, [limit]).read_all()



def connect(source: RevealedSource) -> Any:
    return adbc.connect(get_uri(source))



def stream(source: RevealedSource, query: str, parameters: list[Any] | None = None) -> pa.RecordBatchReader:
    connection = connect(source)
    cursor     = connection.cursor()

    cursor.execute(query, parameters)

    reader = cursor.fetch_record_batch()
    schema = pa.schema([get_field(field) for field in reader.schema])

    return pa.RecordBatchReader.from_batches(schema, get_batches(reader, schema, cursor, connection))



def get_query(config: dict[str, Any]) -> str:
    if config["kind"] == "table":
        return f"SELECT * FROM {get_table(config['schema'], config['table'])}"

    return config["sql"]



# Inclusive below: rows at the last run's bound come again (duplicates, never gaps: a row committed late with the same
# value isn't lost). Bounded above by this run's bound. The cursor is text: cast back to the column's type.
def get_incremental_query(config: dict[str, Any], cursor: str | None, bound: Bound) -> tuple[str, list[Any]]:
    relation = get_relation(config)
    column   = quote_identifier(config["incrementalColumn"])
    cast     = bound.type

    if cursor is None:
        return f"SELECT * FROM {relation} WHERE {column} <= $1::{cast}", [bound.value]

    query = f"SELECT * FROM {relation} WHERE {column} >= $1::{cast} AND {column} <= $2::{cast}"

    return query, [cursor, bound.value]



# What a sync reads from: its table, or its query's result, so an incremental column can filter either.
def get_relation(config: dict[str, Any]) -> str:
    if config["kind"] == "table":
        return get_table(config["schema"], config["table"])

    return f"({config['sql']}) AS q"



def get_table(schema: str, table: str) -> str:
    return f"{quote_identifier(schema)}.{quote_identifier(table)}"



# The source's credential as a libpq URI, every transaction it opens read-only.
def get_uri(source: RevealedSource) -> str:
    login = source.credential

    user     = quote(login["user"], safe="")
    password = quote(login["password"], safe="")
    database = quote(login["database"], safe="")

    params = urlencode({
        "sslmode": "require" if login["ssl"] else "prefer",
        "options": "-c default_transaction_read_only=on",
    }, quote_via=quote)                                     # libpq reads a space as %20, never +

    return f"postgresql://{user}:{password}@{login['host']}:{login['port']}/{database}?{params}"



# Each batch with the plain types of its schema. It holds the cursor and connection open until the last is read, or
# reading fails: the cursor closes its stream once nothing holds it.
def get_batches(reader: pa.RecordBatchReader, schema: pa.Schema, cursor: Any, connection: Any) -> Iterator[pa.RecordBatch]:
    try:
        for batch in reader:
            columns = [to_plain(column, field.type) for column, field in zip(batch.columns, schema)]

            yield pa.RecordBatch.from_arrays(columns, schema=schema)
    finally:
        cursor.close()
        connection.close()



# Postgres types Arrow has no plain type for, as ADBC sends them (extension types), → the closest plain one:
# numeric → decimal(p, s) from its typmod, or text if unconstrained or too wide; uuid, json and the rest → text.
def get_field(field: pa.Field) -> pa.Field:
    if not isinstance(field.type, pa.BaseExtensionType):
        return field

    if getattr(field.type, "type_name", None) == "numeric":
        return field.with_type(get_decimal(field))

    return field.with_type(pa.string())


def get_decimal(field: pa.Field) -> pa.DataType:
    typmod = int(field.metadata.get(b"POSTGRESQL:typmod", b"-1"))

    if typmod < 4:
        return pa.string()

    precision = ((typmod - 4) >> 16) & 0xFFFF
    scale     = (typmod - 4) & 0xFFFF

    if precision > MAX_DECIMAL_PRECISION:
        return pa.string()

    return pa.decimal128(precision, scale)


def to_plain(column: pa.Array, plain_type: pa.DataType) -> pa.Array:
    if not isinstance(column, pa.ExtensionArray):
        return column

    if column.type.extension_name == "arrow.uuid":
        return format_uuids(column.storage)

    return column.storage.cast(plain_type)


# 16 bytes each → "0b5c…-…", vectorised: hex-encoded, then split 8-4-4-4-12.
def format_uuids(storage: pa.Array) -> pa.Array:
    hexes = pl.Series(storage.cast(pa.binary())).bin.encode("hex")
    parts = [hexes.str.slice(start, length) for start, length in UUID_PARTS]

    formatted = pl.select(pl.concat_str(parts, separator="-")).to_series()

    return formatted.to_arrow().cast(pa.string())


def quote_identifier(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'
