"""What Data Connection asks the source while a user waits: Test, Explore and Preview on its page."""

import pyarrow as pa

from quarry.data_connection import RevealedSource, Source, probe

from connector.postgres import check_connection, list_tables, read_sample
from connector.source import SOURCE_RID


@probe.using(source=Source(SOURCE_RID))
def test(source: RevealedSource) -> None:
    check_connection(source)


@probe.using(source=Source(SOURCE_RID))
def explore(source: RevealedSource) -> list[dict[str, str]]:
    return list_tables(source)


@probe.using(source=Source(SOURCE_RID))
def preview(source: RevealedSource, schema: str, table: str, limit: int) -> pa.Table:
    return read_sample(source, schema, table, limit)
