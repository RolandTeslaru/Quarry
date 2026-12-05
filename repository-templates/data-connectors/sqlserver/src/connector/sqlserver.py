"""Reading a SQL Server source through mssql-python: a table, or the result of a query, as typed Arrow batches,
streamed."""

from __future__ import annotations

from contextlib import closing
from dataclasses import dataclass
from typing import Any, Iterator

import mssql_python
import pyarrow as pa

from quarry.data_connection import RevealedSource

# The driver's Rust TDS client, which comes in its wheel. The default, Microsoft's ODBC Driver 18, needs libltdl, which
# the runtime image doesn't have.
mssql_python.native_provider = "mssql-odbc"

# Rows per Arrow batch, the one batch in memory at a time.
BATCH_ROWS = 64 * 1024

# Explore's list: every schema but SQL Server's own (its catalogs, guest and the fixed database roles').
LIST_TABLES = """
    SELECT TABLE_SCHEMA AS [schema], TABLE_NAME AS name
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA NOT IN (
        'sys', 'INFORMATION_SCHEMA', 'guest',
        'db_owner', 'db_accessadmin', 'db_securityadmin', 'db_ddladmin', 'db_backupoperator',
        'db_datareader', 'db_datawriter', 'db_denydatareader', 'db_denydatawriter'
    )
    ORDER BY TABLE_SCHEMA, TABLE_NAME
"""



@dataclass(frozen=True)
class Bound:
    """How far an incremental sync's column goes now: its highest value as text (ISO 8601 for dates and times) and its
    type, to cast a cursor back to it. Both None with no rows yet."""

    value: str | None
    type:  str | None



def read(
    source: RevealedSource,
    config: dict[str, Any],
    cursor: str | None = None,
    bound:  Bound | None = None,
) -> pa.RecordBatchReader:
    """What a sync's config copies, as SQL Server types it: one batch in memory at a time, however big the table. With
    a bound, an incremental sync's rows only: from the cursor (none: from the start) up to the bound."""
    if bound is None:
        return stream(source, get_query(config))

    query, parameters = get_incremental_query(config, cursor, bound)

    return stream(source, query, *parameters)



def get_bound(source: RevealedSource, config: dict[str, Any]) -> Bound:
    """The incremental column's highest value now: what this run reads up to, and the cursor it reports. Taken first,
    so rows written while the sync runs wait for the next run instead of being half-read."""
    highest = f"MAX({quote_identifier(config['incrementalColumn'])})"

    query = f"""
        SELECT CONVERT(nvarchar(64), {highest}, 126),
               CAST(SQL_VARIANT_PROPERTY({highest}, 'BaseType') AS nvarchar(64)),
               CAST(SQL_VARIANT_PROPERTY({highest}, 'Precision') AS int),
               CAST(SQL_VARIANT_PROPERTY({highest}, 'Scale') AS int)
        FROM {get_relation(config)}
    """

    with closing(connect(source)) as connection, connection.cursor() as cursor:
        cursor.execute(query)
        value, base, precision, scale = cursor.fetchone()

    if value is None:
        return Bound(value=None, type=None)

    return Bound(value=value, type=get_sql_type(base, precision, scale))



# The probes: Test, Explore and Preview on the source's page. `closing`, never `with connection`: leaving that commits.
def check_connection(source: RevealedSource) -> None:
    with closing(connect(source)) as connection, connection.cursor() as cursor:
        cursor.execute("SELECT 1")



def list_tables(source: RevealedSource) -> list[dict[str, str]]:
    """The tables and views the source's user can see, without SQL Server's own schemas."""
    with closing(connect(source)) as connection, connection.cursor() as cursor:
        cursor.execute(LIST_TABLES)

        return cursor.arrow().to_pylist()



def read_sample(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    query = f"SELECT TOP (?) * FROM {get_table(schema, table)}"

    return stream(source, query, limit).read_all()



# Never committed: autocommit is off and a connection rolls back what's open when it closes.
def connect(source: RevealedSource) -> Any:
    return mssql_python.connect(get_connection_string(source))



def stream(source: RevealedSource, query: str, *parameters: Any) -> pa.RecordBatchReader:
    connection = connect(source)
    cursor     = connection.cursor()

    cursor.execute(query, *parameters)

    reader = cursor.arrow_reader(BATCH_ROWS)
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

    # No rows yet: nothing to read, and no type to cast to.
    if bound.value is None:
        return f"SELECT * FROM {relation} WHERE 1 = 0", []

    upper = f"{column} <= CAST(? AS {bound.type})"

    if cursor is None:
        return f"SELECT * FROM {relation} WHERE {upper}", [bound.value]

    return f"SELECT * FROM {relation} WHERE {column} >= CAST(? AS {bound.type}) AND {upper}", [cursor, bound.value]



# What a sync reads from: its table, or its query's result, so an incremental column can filter either.
def get_relation(config: dict[str, Any]) -> str:
    if config["kind"] == "table":
        return get_table(config["schema"], config["table"])

    return f"({config['sql']}) AS q"



# A value's type as a cast names it: with its scale for the time types, precision and scale for decimals; text as
# nvarchar(max).
def get_sql_type(base: str, precision: int, scale: int) -> str:
    if base in ("datetime2", "datetimeoffset", "time"):
        return f"{base}({scale})"

    if base in ("decimal", "numeric"):
        return f"{base}({precision}, {scale})"

    if base in ("char", "varchar", "nchar", "nvarchar"):
        return "nvarchar(max)"

    return base



def get_table(schema: str, table: str) -> str:
    return f"{quote_identifier(schema)}.{quote_identifier(table)}"



# The source's credential as an ODBC connection string. ApplicationIntent=ReadOnly sends it to a readable secondary
# where an availability group has one.
def get_connection_string(source: RevealedSource) -> str:
    login = source.credential

    options = {
        "Server":                 f"{login['host']},{login['port']}",
        "Database":               login["database"],
        "UID":                    login["user"],
        "PWD":                    login["password"],
        "Encrypt":                "yes" if login["encrypt"] else "no",
        "TrustServerCertificate": "yes" if login["trustServerCertificate"] else "no",
        "ApplicationIntent":      "ReadOnly",
    }

    return ";".join(f"{key}={quote_value(value)}" for key, value in options.items())



# Each batch with the plain types of its schema. It holds the reader, cursor and connection open until the last is
# read, or reading fails: the driver closes its stream once nothing holds the reader.
def get_batches(reader: Any, schema: pa.Schema, cursor: Any, connection: Any) -> Iterator[pa.RecordBatch]:
    try:
        for batch in reader:
            columns = [to_plain(column, field.type) for column, field in zip(batch.columns, schema)]

            yield pa.RecordBatch.from_arrays(columns, schema=schema)
    finally:
        cursor.close()
        connection.close()



# SQL Server types Arrow sends with no plain Quarry type → text: time (time64, to 100 ns).
def get_field(field: pa.Field) -> pa.Field:
    if pa.types.is_time(field.type):
        return field.with_type(pa.string())

    return field


def to_plain(column: pa.Array, plain_type: pa.DataType) -> pa.Array:
    if column.type == plain_type:
        return column

    return column.cast(plain_type)


def quote_identifier(name: str) -> str:
    return "[" + name.replace("]", "]]") + "]"


# An ODBC value in braces, so `;`, `=` and spaces are its own; a `}` in it is doubled.
def quote_value(value: Any) -> str:
    return "{" + str(value).replace("}", "}}") + "}"
