"""Reading a MySQL or MariaDB source through PyMySQL: a table, or the result of a query, as typed Arrow batches,
streamed."""

from __future__ import annotations

import ssl
from dataclasses import dataclass
from typing import Any, Iterator

import pyarrow as pa
import pyarrow.compute as pc
import pymysql
from pymysql.connections import TEXT_TYPES
from pymysql.constants import FIELD_TYPE, FLAG
from pymysql.converters import encoders
from pymysql.cursors import DictCursor, SSCursor
from pymysql.protocol import FieldDescriptorPacket as Column

from quarry.data_connection import RevealedSource

# Rows a batch holds: the most a sync has in memory at once.
BATCH_SIZE = 10_000

# The widest decimal a plain Arrow decimal holds; wider decimals are kept as text.
MAX_DECIMAL_PRECISION = 38

# The character set MySQL gives a column of bytes. PyMySQL hands those of its TEXT_TYPES over as bytes, not text.
BINARY_CHARSET = 63

# A BIT(1) that's off.
ZERO_BIT = pa.scalar(b"\x00", pa.binary())

# MySQL's zero dates: 0000-00-00, or a date with a zero month or day.
ZERO_DATE = r"^\d{4}-(00|\d{2}-00)"

# MySQL's column types as the protocol sends them → the plain type their text casts to. Any other is text.
TYPES = {
    FIELD_TYPE.TINY:      pa.int32(),
    FIELD_TYPE.SHORT:     pa.int32(),
    FIELD_TYPE.INT24:     pa.int32(),
    FIELD_TYPE.LONG:      pa.int32(),
    FIELD_TYPE.YEAR:      pa.int32(),
    FIELD_TYPE.LONGLONG:  pa.int64(),
    FIELD_TYPE.FLOAT:     pa.float32(),
    FIELD_TYPE.DOUBLE:    pa.float64(),
    FIELD_TYPE.DATE:      pa.date32(),
    FIELD_TYPE.DATETIME:  pa.timestamp("us"),
    FIELD_TYPE.TIMESTAMP: pa.timestamp("us", tz="UTC"),
}

# Every session read-only, with TIMESTAMP columns read in UTC.
SESSION = [
    "SET SESSION TRANSACTION READ ONLY",
    "SET SESSION time_zone = '+00:00'",
]

# Explore's list: every database but MySQL's own.
LIST_TABLES = """
    SELECT table_schema AS `schema`, table_name AS name
    FROM information_schema.tables
    WHERE table_schema NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys')
    ORDER BY table_schema, table_name
"""



@dataclass(frozen=True)
class Bound:
    """How far an incremental sync's column goes now: its highest value as text (None: no rows yet). MySQL converts
    text to the column's type when comparing, and the session reads TIMESTAMP in UTC, so the text round-trips."""

    value: str | None



def read(
    source: RevealedSource,
    config: dict[str, Any],
    cursor: str | None = None,
    bound:  Bound | None = None,
) -> pa.RecordBatchReader:
    """What a sync's config copies, as MySQL types it: one batch in memory at a time, however big the table. With a
    bound, an incremental sync's rows only: from the cursor (none: from the start) up to the bound."""
    if bound is None:
        return stream(source, get_query(config))

    query, parameters = get_incremental_query(config, cursor, bound)

    return stream(source, query, parameters)



def get_bound(source: RevealedSource, config: dict[str, Any]) -> Bound:
    """The incremental column's highest value now: what this run reads up to, and the cursor it reports. Taken first,
    so rows written while the sync runs wait for the next run instead of being half-read."""
    column = quote_identifier(config["incrementalColumn"])
    query  = f"SELECT CAST(MAX({column}) AS CHAR) FROM {get_relation(config)}"

    with connect(source) as connection, connection.cursor() as cursor:
        cursor.execute(query)
        (value,) = cursor.fetchone()

    return Bound(value=value.decode() if isinstance(value, bytes) else value)



# The probes: Test, Explore and Preview on the source's page.
def check_connection(source: RevealedSource) -> None:
    with connect(source) as connection, connection.cursor() as cursor:
        cursor.execute("SELECT 1")



def list_tables(source: RevealedSource) -> list[dict[str, str]]:
    """The tables and views the source's user can see, without MySQL's own databases."""
    with connect(source) as connection, connection.cursor(DictCursor) as cursor:
        cursor.execute(LIST_TABLES)

        return cursor.fetchall()



def read_sample(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    # PyMySQL formats its parameters in with %: a % in a name is doubled.
    name  = get_table(schema, table).replace("%", "%%")
    query = f"SELECT * FROM {name} LIMIT %s"

    return stream(source, query, [limit]).read_all()



def connect(source: RevealedSource) -> pymysql.Connection:
    connection = pymysql.connect(**get_connection_args(source))

    with connection.cursor() as cursor:
        for statement in SESSION:
            cursor.execute(statement)

    return connection



# An unbuffered cursor: rows are read off the socket as they're fetched.
def stream(source: RevealedSource, query: str, parameters: list[Any] | None = None) -> pa.RecordBatchReader:
    connection = connect(source)
    cursor     = connection.cursor(SSCursor)

    cursor.execute(query, parameters)

    # The result's columns as MySQL describes them: the cursor's description leaves out their flags (unsigned).
    columns = cursor._result.fields
    schema  = pa.schema([pa.field(column.name, get_type(column)) for column in columns])

    return pa.RecordBatchReader.from_batches(schema, get_batches(cursor, schema, connection))



def get_query(config: dict[str, Any]) -> str:
    if config["kind"] == "table":
        return f"SELECT * FROM {get_table(config['schema'], config['table'])}"

    return config["sql"]



# Inclusive below: rows at the last run's bound come again (duplicates, never gaps: a row committed late with the same
# value isn't lost). Bounded above by this run's bound. PyMySQL formats its parameters in with %: a % is doubled.
def get_incremental_query(config: dict[str, Any], cursor: str | None, bound: Bound) -> tuple[str, list[Any]]:
    relation = get_relation(config).replace("%", "%%")
    column   = quote_identifier(config["incrementalColumn"]).replace("%", "%%")

    if cursor is None:
        return f"SELECT * FROM {relation} WHERE {column} <= %s", [bound.value]

    return f"SELECT * FROM {relation} WHERE {column} >= %s AND {column} <= %s", [cursor, bound.value]



# What a sync reads from: its table, or its query's result, so an incremental column can filter either.
def get_relation(config: dict[str, Any]) -> str:
    if config["kind"] == "table":
        return get_table(config["schema"], config["table"])

    return f"({config['sql']}) AS q"



def get_table(schema: str, table: str) -> str:
    return f"{quote_identifier(schema)}.{quote_identifier(table)}"



# The source's credential as PyMySQL's arguments. Without SSL required, it still encrypts if the server offers it.
def get_connection_args(source: RevealedSource) -> dict[str, Any]:
    login = source.credential

    return {
        "host":     login["host"],
        "port":     login["port"],
        "user":     login["user"],
        "password": login["password"],
        "database": login["database"],
        "ssl":      get_ssl_context() if login["ssl"] else None,
        "conv":     encoders,                               # no decoders: each value as MySQL sends it, text or bytes
    }



# Encrypted, the server's certificate not checked: as Postgres's sslmode=require.
def get_ssl_context() -> ssl.SSLContext:
    context = ssl.create_default_context()

    context.check_hostname = False
    context.verify_mode    = ssl.CERT_NONE

    return context



# Each batch with the plain types of its schema. It holds the connection open until the last is read, or reading
# fails. It closes the connection, not the cursor: an unbuffered cursor reads every row left before it closes.
def get_batches(cursor: SSCursor, schema: pa.Schema, connection: pymysql.Connection) -> Iterator[pa.RecordBatch]:
    try:
        while rows := cursor.fetchmany(BATCH_SIZE):
            values  = zip(*rows)
            columns = [to_plain(column, field.type) for column, field in zip(values, schema)]

            yield pa.RecordBatch.from_arrays(columns, schema=schema)
    finally:
        connection.close()



# MySQL's types → the closest plain one: integers, floats, dates and times, decimal(p, s) unless wider than 38 digits,
# bytes as binary (BIT(1) as a boolean). The rest is text: TIME (a duration), JSON, ENUM, SET, wide decimals.
def get_type(column: Column) -> pa.DataType:
    unsigned = column.flags & FLAG.UNSIGNED

    if column.type_code in (FIELD_TYPE.DECIMAL, FIELD_TYPE.NEWDECIMAL):
        return get_decimal(column)

    if column.type_code == FIELD_TYPE.LONG and unsigned:
        return pa.int64()

    if column.type_code == FIELD_TYPE.LONGLONG and unsigned:
        return pa.decimal128(20, 0)

    if column.type_code == FIELD_TYPE.BIT and column.length == 1:
        return pa.bool_()

    if column.type_code in TEXT_TYPES and column.charsetnr == BINARY_CHARSET:
        return pa.binary()

    return TYPES.get(column.type_code, pa.string())


# A DECIMAL(p, s)'s length counts its digits, a point if s > 0, and a sign unless it's unsigned.
def get_decimal(column: Column) -> pa.DataType:
    point = int(column.scale > 0)
    sign  = int(not column.flags & FLAG.UNSIGNED)

    precision = column.length - point - sign

    if precision > MAX_DECIMAL_PRECISION:
        return pa.string()

    return pa.decimal128(precision, column.scale)


def to_plain(values: tuple[Any, ...], plain_type: pa.DataType) -> pa.Array:
    if plain_type == pa.binary():
        return pa.array(values, pa.binary())

    if plain_type == pa.bool_():
        return pc.not_equal(pa.array(values, pa.binary()), ZERO_BIT)

    text = pa.array(values, pa.string())

    if pa.types.is_date(plain_type) or pa.types.is_timestamp(plain_type):
        return to_date(text, plain_type)

    return text.cast(plain_type)


# A zero date is no date: null. The rest parse as local times (UTC, for a TIMESTAMP), then take the column's type.
def to_date(text: pa.Array, plain_type: pa.DataType) -> pa.Array:
    zero  = pc.match_substring_regex(text, ZERO_DATE)
    dates = pc.if_else(zero, None, text)

    return dates.cast(pa.timestamp("us")).cast(plain_type)


def quote_identifier(name: str) -> str:
    return "`" + name.replace("`", "``") + "`"
