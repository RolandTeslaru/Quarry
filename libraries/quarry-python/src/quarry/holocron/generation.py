"""Load and index one generation on the tabular database using its scoped Forge login."""

from __future__ import annotations

import json
import sys

import duckdb

from quarry.transforms.io import TransformInput, sql_string

# Where the image installed DuckDB's postgres extension (images/python-transforms/Dockerfile): a job downloads nothing.
EXTENSIONS = "/opt/quarry/duckdb-extensions"


def main() -> int:
    handoff = json.loads(sys.stdin.readline())
    connection = handoff["connection"]

    with duckdb.connect(config={"extension_directory": EXTENSIONS}) as duck:
        duck.execute("LOAD postgres")

        dsn = sql_string(get_dsn(connection))
        schema = sql_string(connection["schema"])
        duck.execute(f"ATTACH {dsn} AS holocron (TYPE postgres, SCHEMA {schema})")

        load_objects(duck, handoff)
        duck.execute("CALL postgres_execute('holocron', 'SELECT objects.populate_generation_search()')")

    return 0


def load_objects(duck: duckdb.DuckDBPyConnection, handoff: dict) -> None:
    connection = handoff["connection"]
    properties = handoff["properties"]

    source = TransformInput(rid="", sequence=0, files=handoff["files"], schema=handoff["schema"]).duckdb_scan()
    table = f"holocron.{identifier(connection['schema'])}.{identifier(connection['table'])}"

    columns = ", ".join(identifier(name) for name in properties)
    selected = ", ".join(
        f"{identifier(property['column'])} AS {identifier(name)}"
        for name, property in properties.items()
    )

    [(count,)] = duck.execute(f"INSERT INTO {table} ({columns}) SELECT {selected} FROM {source}").fetchall()

    print(f"Loaded {count} objects", file=sys.stderr)


def get_dsn(connection: dict) -> str:
    """The index server's login, as libpq connection words."""
    return " ".join([
        f"host={connection['host']}",
        f"port={connection['port']}",
        f"dbname={connection['database']}",
        f"user={connection['user']}",
        f"password={connection['password']}",
    ])


def identifier(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


if __name__ == "__main__":
    sys.exit(main())
