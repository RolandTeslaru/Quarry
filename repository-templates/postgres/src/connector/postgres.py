"""Reading a PostgreSQL source: a table, or the result of a query, as a Polars DataFrame."""

from __future__ import annotations

from typing import Any

import polars as pl
import psycopg
from psycopg import sql

from quarry.data_connection import RevealedSource


def connect(source: RevealedSource) -> psycopg.Connection:
    """A read-only connection, with the source's credential."""
    login = source.credential

    connection = psycopg.connect(
        host=login["host"],
        port=login["port"],
        dbname=login["database"],
        user=login["user"],
        password=login["password"],
        sslmode="require" if login["ssl"] else "prefer",
    )
    connection.read_only = True

    return connection


def read(source: RevealedSource, config: dict[str, Any]) -> pl.DataFrame:
    """What a sync's config copies: one table (`kind: table`), or a query's result (`kind: query`)."""
    with connect(source) as connection:
        return pl.read_database(get_query(config).as_string(connection), connection)


def get_query(config: dict[str, Any]) -> sql.Composable:
    if config["kind"] == "table":
        return sql.SQL("SELECT * FROM {}.{}").format(sql.Identifier(config["schema"]), sql.Identifier(config["table"]))

    return sql.SQL(config["sql"])
