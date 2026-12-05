"""Incremental reading against a real SQL Server: a scratch table of its own, read, changed, read again, dropped.

Skipped unless QUARRY_TEST_SQLSERVER_URL (mssql://user:password@host:port/database) names a database the test may
create a table in, never a source's.
"""

import os
import uuid
from contextlib import closing
from urllib.parse import unquote, urlparse

import pytest

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.sqlserver import connect, get_bound, read

URL = os.environ.get("QUARRY_TEST_SQLSERVER_URL")

pytestmark = pytest.mark.skipif(URL is None, reason="QUARRY_TEST_SQLSERVER_URL isn't set")


def get_source() -> RevealedSource:
    url = urlparse(URL)

    login = {
        "host":                   url.hostname,
        "port":                   url.port or 1433,
        "user":                   unquote(url.username or ""),
        "password":               unquote(url.password or ""),
        "database":               url.path.lstrip("/"),
        "encrypt":                False,
        "trustServerCertificate": True,
    }

    return RevealedSource(
        rid="ri.data-connection.main.source.test",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.test", values=login),
    )


# The connector's own connection, committed here: it never commits on its own.
def execute(sql: str) -> None:
    with closing(connect(get_source())) as connection, connection.cursor() as cursor:
        cursor.execute(sql)
        connection.commit()


@pytest.fixture
def orders():
    """A scratch `orders` with three rows an hour apart, dropped afterwards."""
    table = f"orders_incremental_{uuid.uuid4().hex[:8]}"

    execute(f"CREATE TABLE dbo.{table} (id INT PRIMARY KEY, status NVARCHAR(20), updated_at DATETIME2(7) NOT NULL)")
    execute(f"""
        INSERT INTO dbo.{table} VALUES
            (1, 'open',    '2026-11-01 09:00:00'),
            (2, 'open',    '2026-11-01 10:00:00'),
            (3, 'shipped', '2026-11-01 11:00:00')
    """)

    yield {"kind": "table", "schema": "dbo", "table": table, "incrementalColumn": "updated_at"}

    execute(f"DROP TABLE dbo.{table}")


def ids(config: dict, cursor: str | None, bound) -> list[int]:
    return sorted(read(get_source(), config, cursor, bound).read_all().column("id").to_pylist())


def test_a_first_run_reads_everything_up_to_its_bound_then_the_next_continues_from_it(orders):
    first = get_bound(get_source(), orders)

    assert first.value == "2026-11-01T11:00:00"
    assert first.type == "datetime2(7)"
    assert ids(orders, None, first) == [1, 2, 3]

    # An order updated, a new one: both after the first bound.
    execute(f"UPDATE dbo.{orders['table']} SET status = 'paid', updated_at = '2026-11-02 08:00:00' WHERE id = 1")
    execute(f"INSERT INTO dbo.{orders['table']} VALUES (4, 'open', '2026-11-02 09:00:00')")

    second = get_bound(get_source(), orders)

    # The changed and the new rows, and the one at the first bound again: inclusive below, so duplicates, never gaps.
    assert ids(orders, first.value, second) == [1, 3, 4]


def test_rows_written_after_the_bound_wait_for_the_next_run(orders):
    bound = get_bound(get_source(), orders)

    execute(f"INSERT INTO dbo.{orders['table']} VALUES (5, 'open', '2026-11-03 09:00:00')")

    assert ids(orders, None, bound) == [1, 2, 3]


def test_an_empty_table_has_no_bound_and_reads_nothing(orders):
    execute(f"DELETE FROM dbo.{orders['table']}")

    bound = get_bound(get_source(), orders)

    assert bound.value is None
    assert ids(orders, None, bound) == []
