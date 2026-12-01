import pyarrow as pa

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.sqlserver import get_connection_string, get_field, get_query, quote_identifier, to_plain


def source(**values) -> RevealedSource:
    login = {
        "user":                   "reader",
        "password":               "secret",
        "host":                   "db.internal",
        "port":                   1433,
        "database":               "shop",
        "encrypt":                True,
        "trustServerCertificate": False,
    }

    return RevealedSource(
        rid="ri.data-connection.main.source.x",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.x", values={**login, **values}),
    )


def test_a_table_sync_selects_the_table_quoted():
    query = get_query({"kind": "table", "schema": "dbo", "table": "odd]name"})

    assert query == "SELECT * FROM [dbo].[odd]]name]"


def test_a_query_sync_runs_its_sql():
    assert get_query({"kind": "query", "sql": "SELECT 1"}) == "SELECT 1"


def test_an_identifier_keeps_its_brackets_and_quotes():
    assert quote_identifier('[a"b]') == '[[a"b]]]'


def test_the_connection_string_braces_every_value_and_doubles_a_closing_brace():
    connection_string = get_connection_string(source(user="re;der", password="p}w=1; x"))

    assert ";UID={re;der};" in connection_string
    assert ";PWD={p}}w=1; x};" in connection_string


def test_the_connection_string_names_the_server_with_its_port_and_asks_for_read_only():
    connection_string = get_connection_string(source())

    assert "Server={db.internal,1433}" in connection_string
    assert "Database={shop}" in connection_string
    assert "ApplicationIntent={ReadOnly}" in connection_string


def test_the_connection_string_carries_the_tls_settings():
    encrypted = get_connection_string(source())
    trusting  = get_connection_string(source(encrypt=False, trustServerCertificate=True))

    assert "Encrypt={yes};TrustServerCertificate={no}" in encrypted
    assert "Encrypt={no};TrustServerCertificate={yes}" in trusting


def test_a_time_is_text():
    field = get_field(pa.field("opens", pa.time64("ns")))
    times = pa.array([49530123456700, None], pa.time64("ns"))

    assert field.type == pa.string()
    assert to_plain(times, field.type).to_pylist() == ["13:45:30.123456700", None]


def test_plain_types_are_kept():
    amounts = pa.array([1], pa.decimal128(19, 4))

    assert get_field(pa.field("amount", pa.decimal128(19, 4))).type == pa.decimal128(19, 4)
    assert to_plain(amounts, amounts.type) is amounts
