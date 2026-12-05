"""Incremental reading against a real Postgres: a scratch table of its own, read, changed, read again, dropped.

Skipped unless QUARRY_TEST_POSTGRES_URL names a database the test may create a table in (never a source's).
"""

import os
import uuid
from urllib.parse import unquote, urlparse

import adbc_driver_postgresql.dbapi as adbc
import pytest

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.postgres import get_bound, read

URL = os.environ.get("QUARRY_TEST_POSTGRES_URL")

pytestmark = pytest.mark.skipif(URL is None, reason="QUARRY_TEST_POSTGRES_URL isn't set")


def get_source() -> RevealedSource:
    url = urlparse(URL)

    login = {
        "host":     url.hostname,
        "port":     url.port or 5432,
        "user":     unquote(url.username or ""),
        "password": unquote(url.password or ""),
        "database": url.path.lstrip("/"),
        "ssl":      False,
    }

    return RevealedSource(
        rid="ri.data-connection.main.source.test",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.test", values=login),
    )


@pytest.fixture
def orders():
    """A scratch `orders` with three rows an hour apart, dropped afterwards."""
    table = f"orders_incremental_{uuid.uuid4().hex[:8]}"

    with adbc.connect(URL, autocommit=True) as connection, connection.cursor() as cursor:
        # One statement per execute: ADBC sends each as a single query.
        cursor.execute(f"CREATE TABLE public.{table} (id integer PRIMARY KEY, status text, updated_at timestamptz NOT NULL)")
        cursor.execute(f"""
            INSERT INTO public.{table} VALUES
                (1, 'open',    '2026-11-01 09:00:00+00'),
                (2, 'open',    '2026-11-01 10:00:00+00'),
                (3, 'shipped', '2026-11-01 11:00:00+00')
        """)

    yield table

    with adbc.connect(URL, autocommit=True) as connection, connection.cursor() as cursor:
        cursor.execute(f"DROP TABLE public.{table}")


def execute(sql: str) -> None:
    with adbc.connect(URL, autocommit=True) as connection, connection.cursor() as cursor:
        cursor.execute(sql)


def ids(source: RevealedSource, config: dict, cursor: str | None, bound) -> list[int]:
    return sorted(read(source, config, cursor, bound).read_all().column("id").to_pylist())


def test_a_first_run_reads_everything_up_to_its_bound_then_the_next_continues_from_it(orders):
    source = get_source()
    config = {"kind": "table", "schema": "public", "table": orders, "incrementalColumn": "updated_at"}

    first = get_bound(source, config)

    assert first.type == "timestamp with time zone"
    assert ids(source, config, None, first) == [1, 2, 3]

    # An order updated, a new one: both after the first bound.
    execute(f"UPDATE public.{orders} SET status = 'paid', updated_at = '2026-11-02 08:00:00+00' WHERE id = 1")
    execute(f"INSERT INTO public.{orders} VALUES (4, 'open', '2026-11-02 09:00:00+00')")

    second = get_bound(source, config)

    # The changed and the new rows, and the one at the first bound again: inclusive below, so duplicates, never gaps.
    assert ids(source, config, first.value, second) == [1, 3, 4]


def test_rows_written_after_the_bound_wait_for_the_next_run(orders):
    source = get_source()
    config = {"kind": "table", "schema": "public", "table": orders, "incrementalColumn": "updated_at"}

    bound = get_bound(source, config)

    # Written while the run reads: past its bound.
    execute(f"INSERT INTO public.{orders} VALUES (5, 'open', '2026-11-03 09:00:00+00')")

    assert ids(source, config, None, bound) == [1, 2, 3]


def test_an_empty_table_has_no_bound_value_and_reads_nothing(orders):
    source = get_source()
    config = {"kind": "table", "schema": "public", "table": orders, "incrementalColumn": "updated_at"}

    execute(f"DELETE FROM public.{orders}")

    bound = get_bound(source, config)

    assert bound.value is None
    assert ids(source, config, None, bound) == []
