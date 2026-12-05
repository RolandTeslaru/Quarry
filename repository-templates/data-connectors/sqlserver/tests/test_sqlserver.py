import pyarrow as pa

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.sqlserver import (
    Bound,
    get_connection_string,
    get_field,
    get_incremental_query,
    get_query,
    get_relation,
    get_sql_type,
    quote_identifier,
    to_plain,
)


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



ORDERS = {"kind": "table", "schema": "dbo", "table": "orders", "incrementalColumn": "updated_at"}
BOUND  = Bound(value="2026-11-02T14:30:00", type="datetime2(7)")


def test_an_incremental_first_run_reads_up_to_the_bound_cast_to_the_column_s_type():
    query, parameters = get_incremental_query(ORDERS, None, BOUND)

    assert query == "SELECT * FROM [dbo].[orders] WHERE [updated_at] <= CAST(? AS datetime2(7))"
    assert parameters == ["2026-11-02T14:30:00"]


def test_an_incremental_run_reads_from_its_cursor_inclusive_up_to_the_bound():
    query, parameters = get_incremental_query(ORDERS, "2026-11-01T09:00:00", BOUND)

    assert query == (
        "SELECT * FROM [dbo].[orders] "
        "WHERE [updated_at] >= CAST(? AS datetime2(7)) AND [updated_at] <= CAST(? AS datetime2(7))"
    )
    assert parameters == ["2026-11-01T09:00:00", "2026-11-02T14:30:00"]


def test_an_empty_relation_reads_nothing():
    assert get_incremental_query(ORDERS, None, Bound(value=None, type=None)) == ("SELECT * FROM [dbo].[orders] WHERE 1 = 0", [])


def test_an_incremental_query_sync_filters_its_result():
    assert get_relation({"kind": "query", "sql": "SELECT * FROM orders"}) == "(SELECT * FROM orders) AS q"


def test_a_value_s_type_names_its_scale_or_precision_where_a_cast_needs_it():
    assert get_sql_type("datetime2", 27, 7) == "datetime2(7)"
    assert get_sql_type("decimal", 12, 2) == "decimal(12, 2)"
    assert get_sql_type("nvarchar", 0, 0) == "nvarchar(max)"
    assert get_sql_type("bigint", 19, 0) == "bigint"
