"""What Data Connection asks a source while a user waits: Test, Explore and Preview on its page. Every ClickHouse source
is asked through this code, given the source it's for."""

import pyarrow as pa

from quarry.data_connection import RevealedSource, probe

from connector.clickhouse import check_connection, list_tables, read_sample


@probe
def test(source: RevealedSource) -> None:
    check_connection(source)


@probe
def explore(source: RevealedSource) -> list[dict[str, str]]:
    return list_tables(source)


@probe
def preview(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    return read_sample(source, schema, table, limit)
