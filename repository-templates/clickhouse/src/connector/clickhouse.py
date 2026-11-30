"""Reading a ClickHouse source through its HTTP interface: a table, or the result of a query, as an Arrow stream."""

from __future__ import annotations

from typing import Any, Iterable, Iterator

import clickhouse_connect
import pyarrow as pa
from clickhouse_connect.driver.client import Client

from quarry.data_connection import RevealedSource

# Every result as plain Arrow: text as Utf8, not Binary; LowCardinality decoded, not a dictionary.
ARROW_SETTINGS = {
    "output_format_arrow_string_as_string":              1,
    "output_format_arrow_low_cardinality_as_dictionary": 0,
}

# Reads only: a query can still change settings, but never `readonly` itself.
READONLY = 2

# The widest decimal a plain Arrow decimal holds; wider decimals are kept as text.
MAX_DECIMAL_PRECISION = 38

# What ClickHouse sends each type as, by name: `{}` is the column. Any type not here is sent as its text.
CONVERSIONS = {
    "Int8":            "{}",
    "Int16":           "{}",
    "Int32":           "{}",
    "Int64":           "{}",
    "Float32":         "{}",
    "Float64":         "{}",
    "Bool":            "{}",
    "String":          "{}",
    "Date32":          "{}",
    "DateTime64":      "{}",

    "UInt8":           "toInt16({})",               # unsigned → the next signed type
    "UInt16":          "toInt32({})",
    "UInt32":          "toInt64({})",
    "UInt64":          "toDecimal128({}, 0)",       # beyond a long: a decimal holds every value
    "BFloat16":        "toFloat32({})",
    "Date":            "toDate32({})",
    "DateTime":        "toDateTime64({}, 0)",       # Arrow would get its seconds as a plain number
    "Nothing":         "CAST({} AS Nullable(String))",

    "Array":           "toJSONString({})",          # Quarry has no list or struct type yet
    "Map":             "toJSONString({})",
    "Tuple":           "toJSONString({})",
    "Nested":          "toJSONString({})",
    "JSON":            "toJSONString({})",
    "Object":          "toJSONString({})",
    "Variant":         "toJSONString({})",
    "Dynamic":         "toJSONString({})",
    "Point":           "toJSONString({})",
    "Ring":            "toJSONString({})",
    "LineString":      "toJSONString({})",
    "MultiLineString": "toJSONString({})",
    "Polygon":         "toJSONString({})",
    "MultiPolygon":    "toJSONString({})",
}

# Wrappers Arrow carries as the type they wrap: Nullable as the column's nulls, LowCardinality decoded.
WRAPPERS = ("Nullable(", "LowCardinality(")

# Explore's list: every database but ClickHouse's own.
LIST_TABLES = """
    SELECT database AS schema, name
    FROM system.tables
    WHERE database NOT IN ('system', 'information_schema', 'INFORMATION_SCHEMA') AND NOT is_temporary
    ORDER BY database, name
"""



def read(source: RevealedSource, config: dict[str, Any]) -> pa.RecordBatchReader:
    """What a sync's config copies, as plain types: one batch in memory at a time, however big the table."""
    return stream(source, get_query(config))



# The probes: Test, Explore and Preview on the source's page.
def check_connection(source: RevealedSource) -> None:
    with connect(source) as client:
        client.query("SELECT 1")



def list_tables(source: RevealedSource) -> list[dict[str, str]]:
    """The tables and views the source's user can see, without ClickHouse's own databases."""
    with connect(source) as client:
        return list(client.query(LIST_TABLES).named_results())



def read_sample(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    query = f"SELECT * FROM {get_table(schema, table)} LIMIT {{limit:UInt64}}"

    return stream(source, query, {"limit": limit}).read_all()



# Every query read-only. A user its profile already makes read-only can't change `readonly`, and needs nothing.
def connect(source: RevealedSource) -> Client:
    login = source.credential

    client = clickhouse_connect.get_client(
        host=login["host"],
        port=login["port"],
        username=login["user"],
        password=login["password"],
        database=login["database"],
        secure=login["secure"],
        settings=ARROW_SETTINGS,
    )

    if client.server_settings["readonly"].value == "0":
        client.set_client_setting("readonly", READONLY)

    return client



# DESCRIBE types the query's columns before it runs, and picks each one's conversion. ClickHouse sends the stream's
# schema before its rows, so an empty result keeps it.
def stream(source: RevealedSource, query: str, parameters: dict[str, Any] | None = None) -> pa.RecordBatchReader:
    client  = connect(source)
    columns = client.query(f"DESCRIBE TABLE {get_subquery(query)}", parameters).named_results()

    response = client.raw_stream(get_plain_query(query, columns), parameters, fmt="ArrowStream")
    reader   = pa.ipc.open_stream(response)

    return pa.RecordBatchReader.from_batches(reader.schema, get_batches(reader, response, client))



def get_query(config: dict[str, Any]) -> str:
    if config["kind"] == "table":
        return f"SELECT * FROM {get_table(config['schema'], config['table'])}"

    return config["sql"]



def get_table(schema: str, table: str) -> str:
    return f"{quote_identifier(schema)}.{quote_identifier(table)}"



def get_plain_query(query: str, columns: Iterable[dict[str, Any]]) -> str:
    selected = [get_column(column["name"], column["type"]) for column in columns]

    return f"SELECT {', '.join(selected)} FROM {get_subquery(query)} AS source"



# On lines of its own: a query ending in a comment would swallow the bracket.
def get_subquery(query: str) -> str:
    return f"(\n{query}\n)"



# Each batch as ClickHouse sends it. It holds the response and client open until the last is read, or reading fails.
def get_batches(reader: pa.RecordBatchReader, response: Any, client: Client) -> Iterator[pa.RecordBatch]:
    try:
        yield from reader
    finally:
        response.close()
        client.close()



# One column, converted by ClickHouse onto the closest plain type: integers wider than a long, uuids, IPs, enums and
# wide decimals → text; arrays, maps, tuples and JSON → JSON text.
def get_column(name: str, column_type: str) -> str:
    column     = f"source.{quote_identifier(name)}"
    conversion = get_conversion(get_wrapped_type(column_type))

    return f"{conversion.format(column)} AS {quote_identifier(name)}"


def get_conversion(column_type: str) -> str:
    name = column_type.split("(")[0]

    if name == "Decimal":
        return get_decimal(column_type)

    return CONVERSIONS.get(name, "toString({})")


def get_decimal(column_type: str) -> str:
    precision = int(column_type.removeprefix("Decimal(").split(",")[0])

    if precision > MAX_DECIMAL_PRECISION:
        return "toString({})"

    return "{}"


# LowCardinality(Nullable(String)) → String.
def get_wrapped_type(column_type: str) -> str:
    while column_type.startswith(WRAPPERS):
        column_type = column_type[column_type.index("(") + 1 : -1]

    return column_type


# A backslash escapes inside backticks, so it's escaped too.
def quote_identifier(name: str) -> str:
    return "`" + name.replace("\\", "\\\\").replace("`", "\\`") + "`"
