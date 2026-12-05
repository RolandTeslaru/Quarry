import pyarrow as pa

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.postgres import Bound, get_decimal, get_incremental_query, get_query, get_relation, get_uri


def source(**values) -> RevealedSource:
    login = {"user": "reader", "password": "secret", "host": "db.internal", "port": 5432, "database": "shop", "ssl": True}

    return RevealedSource(
        rid="ri.data-connection.main.source.x",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.x", values={**login, **values}),
    )


def numeric(typmod: int) -> pa.Field:
    return pa.field("amount", pa.string(), metadata={b"POSTGRESQL:typmod": str(typmod).encode()})


def test_a_table_sync_selects_the_table_quoted():
    query = get_query({"kind": "table", "schema": "public", "table": 'odd"name'})

    assert query == 'SELECT * FROM "public"."odd""name"'


def test_a_query_sync_runs_its_sql():
    assert get_query({"kind": "query", "sql": "SELECT 1"}) == "SELECT 1"


def test_the_uri_escapes_the_login_and_opens_read_only_transactions():
    uri = get_uri(source(user="re@der", password="p/ss word"))

    assert uri.startswith("postgresql://re%40der:p%2Fss%20word@db.internal:5432/shop?")
    assert "sslmode=require" in uri
    assert "options=-c%20default_transaction_read_only%3Don" in uri


def test_without_ssl_the_uri_prefers_it():
    assert "sslmode=prefer" in get_uri(source(ssl=False))


def test_a_constrained_numeric_is_a_decimal_of_its_precision_and_scale():
    typmod = ((12 << 16) | 2) + 4                       # numeric(12, 2)

    assert get_decimal(numeric(typmod)) == pa.decimal128(12, 2)


def test_an_unconstrained_or_too_wide_numeric_is_text():
    too_wide = ((40 << 16) | 2) + 4

    assert get_decimal(numeric(-1)) == pa.string()
    assert get_decimal(numeric(too_wide)) == pa.string()



ORDERS = {"kind": "table", "schema": "public", "table": "orders", "incrementalColumn": "updated_at"}
BOUND  = Bound(value="2026-11-02 14:30:00+00", type="timestamp with time zone")


def test_an_incremental_first_run_reads_up_to_the_bound():
    query, parameters = get_incremental_query(ORDERS, None, BOUND)

    assert query == 'SELECT * FROM "public"."orders" WHERE "updated_at" <= $1::timestamp with time zone'
    assert parameters == ["2026-11-02 14:30:00+00"]


def test_an_incremental_run_reads_from_its_cursor_inclusive_up_to_the_bound():
    query, parameters = get_incremental_query(ORDERS, "2026-11-01 09:00:00+00", BOUND)

    assert query == (
        'SELECT * FROM "public"."orders" '
        'WHERE "updated_at" >= $1::timestamp with time zone AND "updated_at" <= $2::timestamp with time zone'
    )
    assert parameters == ["2026-11-01 09:00:00+00", "2026-11-02 14:30:00+00"]


def test_an_incremental_query_sync_filters_its_result():
    config = {"kind": "query", "sql": "SELECT * FROM orders WHERE region = 1", "incrementalColumn": "updated_at"}

    assert get_relation(config) == "(SELECT * FROM orders WHERE region = 1) AS q"
    assert get_incremental_query(config, None, BOUND)[0].startswith(
        'SELECT * FROM (SELECT * FROM orders WHERE region = 1) AS q WHERE "updated_at" <= $1',
    )
