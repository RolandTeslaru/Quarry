from typing import Any

import pytest

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

import connector.clickhouse as clickhouse
from connector.clickhouse import (
    Bound,
    get_column,
    get_incremental_query,
    get_plain_query,
    get_query,
    get_relation,
    quote_identifier,
)


class FakeSetting:

    def __init__(self, value: str):
        self.value = value


class FakeClient:

    def __init__(self, readonly: str, **login):
        self.login           = login
        self.server_settings = {"readonly": FakeSetting(readonly)}
        self.settings        = {}

    def set_client_setting(self, key: str, value: int) -> None:
        self.settings[key] = value


def source(**values) -> RevealedSource:
    login = {"user": "reader", "password": "secret", "host": "ch.internal", "port": 8443, "database": "shop", "secure": True}

    return RevealedSource(
        rid="ri.data-connection.main.source.x",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.x", values={**login, **values}),
    )


def connect_as(monkeypatch, readonly: str) -> Any:
    monkeypatch.setattr(clickhouse.clickhouse_connect, "get_client", lambda **login: FakeClient(readonly, **login))

    return clickhouse.connect(source())


def test_a_table_sync_selects_the_table_quoted():
    query = get_query({"kind": "table", "schema": "default", "table": "odd`name"})

    assert query == "SELECT * FROM `default`.`odd\\`name`"


def test_a_query_sync_runs_its_sql():
    assert get_query({"kind": "query", "sql": "SELECT 1"}) == "SELECT 1"


def test_a_backslash_in_a_name_is_escaped():
    assert quote_identifier("a\\b") == "`a\\\\b`"


def test_the_client_logs_in_with_the_credential_and_asks_for_plain_arrow(monkeypatch):
    client = connect_as(monkeypatch, "0")

    assert client.login == {
        "host":     "ch.internal",
        "port":     8443,
        "username": "reader",
        "password": "secret",
        "database": "shop",
        "secure":   True,
        "settings": clickhouse.ARROW_SETTINGS,
    }


def test_every_query_is_read_only_for_a_user_that_may_write(monkeypatch):
    assert connect_as(monkeypatch, "0").settings == {"readonly": 2}


def test_a_read_only_user_keeps_its_profiles_readonly(monkeypatch):
    assert connect_as(monkeypatch, "1").settings == {}
    assert connect_as(monkeypatch, "2").settings == {}


@pytest.mark.parametrize("column_type", [
    "Int8", "Int64", "Float32", "Float64", "Bool", "String", "Date32", "DateTime64(3, 'UTC')", "Decimal(38, 10)",
    "Nullable(Int32)", "LowCardinality(String)", "LowCardinality(Nullable(String))",
])
def test_a_plain_column_is_read_as_it_is(column_type):
    assert get_column("c", column_type) == "source.`c` AS `c`"


@pytest.mark.parametrize("column_type, expression", [
    ("UInt8", "toInt16(source.`c`)"),
    ("UInt32", "toInt64(source.`c`)"),
    ("Nullable(UInt64)", "toDecimal128(source.`c`, 0)"),
    ("Int128", "toString(source.`c`)"),
    ("UInt256", "toString(source.`c`)"),
    ("Decimal(50, 5)", "toString(source.`c`)"),
    ("BFloat16", "toFloat32(source.`c`)"),
    ("Date", "toDate32(source.`c`)"),
    ("DateTime('Asia/Tokyo')", "toDateTime64(source.`c`, 0)"),
    ("Nullable(UUID)", "toString(source.`c`)"),
    ("IPv6", "toString(source.`c`)"),
    ("Enum8('red' = 1, 'green' = 2)", "toString(source.`c`)"),
    ("FixedString(4)", "toString(source.`c`)"),
    ("Nullable(Nothing)", "CAST(source.`c` AS Nullable(String))"),
])
def test_a_column_without_a_plain_type_is_converted(column_type, expression):
    assert get_column("c", column_type) == f"{expression} AS `c`"


@pytest.mark.parametrize("column_type", [
    "Array(Nullable(String))", "Map(String, UInt64)", "Tuple(\n    a Int32,\n    b Date)", "JSON",
    "Variant(String, UInt8)",
])
def test_lists_maps_tuples_and_json_are_json_text(column_type):
    assert get_column("c", column_type) == "toJSONString(source.`c`) AS `c`"


def test_the_plain_query_reads_from_the_query_on_lines_of_its_own():
    columns = [{"name": "id", "type": "UUID"}, {"name": "odd`col", "type": "Int32"}]

    query = get_plain_query("SELECT * FROM t -- a comment", columns)

    assert query == (
        "SELECT toString(source.`id`) AS `id`, source.`odd\\`col` AS `odd\\`col` "
        "FROM (\nSELECT * FROM t -- a comment\n) AS source"
    )



ORDERS = {"kind": "table", "schema": "shop", "table": "orders", "incrementalColumn": "updated_at"}
BOUND  = Bound(value="2026-11-02 14:30:00.000000", type="DateTime64(6, 'UTC')")


def test_an_incremental_first_run_reads_up_to_the_bound_typed_as_the_column():
    query, parameters = get_incremental_query(ORDERS, None, BOUND)

    assert query == "SELECT * FROM `shop`.`orders` WHERE `updated_at` <= {bound:DateTime64(6, 'UTC')}"
    assert parameters == {"bound": "2026-11-02 14:30:00.000000"}


def test_an_incremental_run_reads_from_its_cursor_inclusive_up_to_the_bound():
    query, parameters = get_incremental_query(ORDERS, "2026-11-01 09:00:00.000000", BOUND)

    assert query == (
        "SELECT * FROM `shop`.`orders` "
        "WHERE `updated_at` >= {cursor:DateTime64(6, 'UTC')} AND `updated_at` <= {bound:DateTime64(6, 'UTC')}"
    )
    assert parameters == {"cursor": "2026-11-01 09:00:00.000000", "bound": "2026-11-02 14:30:00.000000"}


def test_an_empty_relation_reads_nothing():
    assert get_incremental_query(ORDERS, None, Bound(value=None, type="DateTime64(6)")) == (
        "SELECT * FROM `shop`.`orders` WHERE 0",
        {},
    )


def test_an_incremental_query_sync_filters_its_result():
    assert get_relation({"kind": "query", "sql": "SELECT * FROM orders"}) == "(\nSELECT * FROM orders\n) AS q"
