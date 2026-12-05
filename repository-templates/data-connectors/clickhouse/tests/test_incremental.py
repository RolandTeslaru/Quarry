"""Incremental reading against a real ClickHouse: a scratch table of its own, read, changed, read again, dropped.

Skipped unless QUARRY_TEST_CLICKHOUSE_URL (clickhouse://user:password@host:port/database, the HTTP port) names a
database the test may create a table in, never a source's.
"""

import os
import uuid
from urllib.parse import unquote, urlparse

import clickhouse_connect
import pytest

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.clickhouse import get_bound, read

URL = os.environ.get("QUARRY_TEST_CLICKHOUSE_URL")

pytestmark = pytest.mark.skipif(URL is None, reason="QUARRY_TEST_CLICKHOUSE_URL isn't set")


def get_login() -> dict:
    url = urlparse(URL)

    return {
        "host":     url.hostname,
        "port":     url.port or 8123,
        "user":     unquote(url.username or ""),
        "password": unquote(url.password or ""),
        "database": url.path.lstrip("/"),
        "secure":   False,
    }


def get_source() -> RevealedSource:
    return RevealedSource(
        rid="ri.data-connection.main.source.test",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.test", values=get_login()),
    )


# Its own client: the connector's makes every query read-only.
def execute(sql: str) -> None:
    login = get_login()

    client = clickhouse_connect.get_client(
        host=login["host"],
        port=login["port"],
        username=login["user"],
        password=login["password"],
        database=login["database"],
    )

    with client:
        client.command(sql)


@pytest.fixture
def orders():
    """A scratch `orders` with three rows an hour apart, dropped afterwards."""
    table = f"orders_incremental_{uuid.uuid4().hex[:8]}"

    execute(f"CREATE TABLE {table} (id Int32, status String, updated_at DateTime64(6, 'UTC')) ENGINE = MergeTree ORDER BY id")
    execute(f"""
        INSERT INTO {table} VALUES
            (1, 'open',    '2026-11-01 09:00:00'),
            (2, 'open',    '2026-11-01 10:00:00'),
            (3, 'shipped', '2026-11-01 11:00:00')
    """)

    yield {"kind": "table", "schema": get_login()["database"], "table": table, "incrementalColumn": "updated_at"}

    execute(f"DROP TABLE {table}")


def ids(config: dict, cursor: str | None, bound) -> list[int]:
    return sorted(read(get_source(), config, cursor, bound).read_all().column("id").to_pylist())


def test_a_first_run_reads_everything_up_to_its_bound_then_the_next_continues_from_it(orders):
    first = get_bound(get_source(), orders)

    assert first.value == "2026-11-01 11:00:00.000000"
    assert first.type == "DateTime64(6, 'UTC')"
    assert ids(orders, None, first) == [1, 2, 3]

    # An order "updated" the ClickHouse way, as a newer row; a new one: both after the first bound.
    execute(f"INSERT INTO {orders['table']} VALUES (1, 'paid', '2026-11-02 08:00:00'), (4, 'open', '2026-11-02 09:00:00')")

    second = get_bound(get_source(), orders)

    # The new versions, and the one at the first bound again: inclusive below, so duplicates, never gaps.
    assert ids(orders, first.value, second) == [1, 3, 4]


def test_rows_written_after_the_bound_wait_for_the_next_run(orders):
    bound = get_bound(get_source(), orders)

    execute(f"INSERT INTO {orders['table']} VALUES (5, 'open', '2026-11-03 09:00:00')")

    assert ids(orders, None, bound) == [1, 2, 3]


def test_an_empty_table_has_no_bound_value_and_reads_nothing(orders):
    execute(f"TRUNCATE TABLE {orders['table']}")

    bound = get_bound(get_source(), orders)

    assert bound.value is None
    assert ids(orders, None, bound) == []
