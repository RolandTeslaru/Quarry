import pyarrow as pa

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.postgres import get_decimal, get_query, get_uri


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
