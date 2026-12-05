import ssl
from types import SimpleNamespace

import pyarrow as pa
from pymysql.constants import FIELD_TYPE, FLAG

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.mysql import Bound, get_connection_args, get_incremental_query, get_query, get_relation, get_type, to_plain


def source(**values) -> RevealedSource:
    login = {"user": "reader", "password": "secret", "host": "db.internal", "port": 3306, "database": "shop", "ssl": True}

    return RevealedSource(
        rid="ri.data-connection.main.source.x",
        config={},
        credential=RevealedCredential(rid="ri.keychain.main.credential.x", values={**login, **values}),
    )


# A result column as MySQL describes it; 255 is utf8mb4, 63 binary.
def column(type_code: int, flags: int = 0, length: int = 0, scale: int = 0, charsetnr: int = 63) -> SimpleNamespace:
    return SimpleNamespace(type_code=type_code, flags=flags, length=length, scale=scale, charsetnr=charsetnr)


def test_a_table_sync_selects_the_table_quoted():
    query = get_query({"kind": "table", "schema": "shop", "table": "odd`name"})

    assert query == "SELECT * FROM `shop`.`odd``name`"


def test_a_query_sync_runs_its_sql():
    assert get_query({"kind": "query", "sql": "SELECT 1"}) == "SELECT 1"


def test_the_login_reaches_the_driver_as_is():
    args = get_connection_args(source(user="re@der", password="p/ss word%"))

    assert args["user"] == "re@der"
    assert args["password"] == "p/ss word%"
    assert (args["host"], args["port"], args["database"]) == ("db.internal", 3306, "shop")


def test_with_ssl_the_connection_requires_it_without_checking_the_certificate():
    context = get_connection_args(source())["ssl"]

    assert isinstance(context, ssl.SSLContext)
    assert context.verify_mode == ssl.CERT_NONE


def test_without_ssl_the_driver_prefers_it():
    assert get_connection_args(source(ssl=False))["ssl"] is None


def test_integers_are_plain_and_unsigned_ones_never_overflow():
    assert get_type(column(FIELD_TYPE.TINY, FLAG.UNSIGNED)) == pa.int32()
    assert get_type(column(FIELD_TYPE.LONG)) == pa.int32()
    assert get_type(column(FIELD_TYPE.LONG, FLAG.UNSIGNED)) == pa.int64()
    assert get_type(column(FIELD_TYPE.LONGLONG)) == pa.int64()
    assert get_type(column(FIELD_TYPE.LONGLONG, FLAG.UNSIGNED)) == pa.decimal128(20, 0)


def test_a_decimal_is_a_decimal_of_its_precision_and_scale():
    signed   = column(FIELD_TYPE.NEWDECIMAL, length=12, scale=2)                      # DECIMAL(10, 2)
    unsigned = column(FIELD_TYPE.NEWDECIMAL, FLAG.UNSIGNED, length=11, scale=2)       # DECIMAL(10, 2) UNSIGNED
    integral = column(FIELD_TYPE.NEWDECIMAL, length=13)                               # DECIMAL(12, 0)

    assert get_type(signed) == pa.decimal128(10, 2)
    assert get_type(unsigned) == pa.decimal128(10, 2)
    assert get_type(integral) == pa.decimal128(12, 0)


def test_a_decimal_wider_than_38_digits_is_text():
    assert get_type(column(FIELD_TYPE.NEWDECIMAL, length=67, scale=30)) == pa.string()


def test_bytes_are_binary_and_text_is_text():
    assert get_type(column(FIELD_TYPE.BLOB)) == pa.binary()
    assert get_type(column(FIELD_TYPE.GEOMETRY)) == pa.binary()
    assert get_type(column(FIELD_TYPE.BLOB, charsetnr=255)) == pa.string()
    assert get_type(column(FIELD_TYPE.VAR_STRING, charsetnr=255)) == pa.string()


def test_a_single_bit_is_a_boolean_and_a_wider_one_binary():
    assert get_type(column(FIELD_TYPE.BIT, length=1)) == pa.bool_()
    assert get_type(column(FIELD_TYPE.BIT, length=8)) == pa.binary()


def test_time_json_and_the_rest_are_text():
    assert get_type(column(FIELD_TYPE.TIME)) == pa.string()
    assert get_type(column(FIELD_TYPE.JSON)) == pa.string()
    assert get_type(column(FIELD_TYPE.NULL)) == pa.string()


def test_values_cast_from_their_text():
    decimals = to_plain(("-12345678.90", None), pa.decimal128(10, 2))
    unsigned = to_plain(("18446744073709551615",), pa.decimal128(20, 0))

    assert decimals.to_pylist()[1] is None
    assert str(decimals[0]) == "-12345678.90"
    assert str(unsigned[0]) == "18446744073709551615"


def test_bits_are_booleans():
    assert to_plain((b"\x01", b"\x00", None), pa.bool_()).to_pylist() == [True, False, None]


def test_zero_dates_are_null():
    dates      = to_plain(("2024-02-29", "0000-00-00", "2020-00-15", None), pa.date32())
    timestamps = to_plain(("2024-02-29 13:14:15.123456", "2020-05-00 10:00:00"), pa.timestamp("us"))

    assert str(dates[0]) == "2024-02-29"
    assert dates.to_pylist()[1:] == [None, None, None]
    assert timestamps.to_pylist()[1] is None
    assert str(timestamps[0]) == "2024-02-29 13:14:15.123456"


def test_a_timestamp_is_utc():
    timestamps = to_plain(("2024-02-29 13:14:15",), pa.timestamp("us", tz="UTC"))

    assert timestamps.type == pa.timestamp("us", tz="UTC")
    assert timestamps[0].value == 1709212455000000



ORDERS = {"kind": "table", "schema": "shop", "table": "orders", "incrementalColumn": "updated_at"}
BOUND  = Bound(value="2026-11-02 14:30:00.000000")


def test_an_incremental_first_run_reads_up_to_the_bound():
    query, parameters = get_incremental_query(ORDERS, None, BOUND)

    assert query == "SELECT * FROM `shop`.`orders` WHERE `updated_at` <= %s"
    assert parameters == ["2026-11-02 14:30:00.000000"]


def test_an_incremental_run_reads_from_its_cursor_inclusive_up_to_the_bound():
    query, parameters = get_incremental_query(ORDERS, "2026-11-01 09:00:00.000000", BOUND)

    assert query == "SELECT * FROM `shop`.`orders` WHERE `updated_at` >= %s AND `updated_at` <= %s"
    assert parameters == ["2026-11-01 09:00:00.000000", "2026-11-02 14:30:00.000000"]


def test_an_incremental_query_sync_filters_its_result_with_its_percent_signs_escaped():
    config = {"kind": "query", "sql": "SELECT * FROM orders WHERE code LIKE 'A%'", "incrementalColumn": "updated_at"}

    assert get_relation(config) == "(SELECT * FROM orders WHERE code LIKE 'A%') AS q"
    assert get_incremental_query(config, None, BOUND)[0] == (
        "SELECT * FROM (SELECT * FROM orders WHERE code LIKE 'A%%') AS q WHERE `updated_at` <= %s"
    )
