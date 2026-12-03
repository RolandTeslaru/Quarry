"""One generation of an object type's index, as its job runs it (Holocron.GenerationJob).

    python -m quarry.holocron.generation < handoff.json

The handoff, stdin's one line, gives the object type's merged dataset as signed URLs with its schema, each property's
column, and the generation its runner opened: the index server, the one table to load, and a login that may only
INSERT into it. DuckDB loads the dataset into that table in one statement; a duplicate or null primary key fails it.
Prints how many objects it loaded, and exits 0; anything failing exits 1, with the reason on stderr. The runner
commits or aborts the generation by that.
"""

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
    properties = handoff["properties"]

    source = TransformInput(rid="", sequence=0, files=handoff["files"], schema=handoff["schema"]).duckdb_scan()
    table = f"holocron.{identifier(connection['schema'])}.{identifier(connection['table'])}"

    columns = ", ".join(identifier(name) for name in properties)
    selected = ", ".join(
        f"{identifier(property['column'])} AS {identifier(name)}"
        for name, property in properties.items()
    )

    duck = duckdb.connect(config={"extension_directory": EXTENSIONS})

    duck.execute("LOAD postgres")
    dsn = sql_string(get_dsn(connection))
    schema = sql_string(connection["schema"])

    duck.execute(f"ATTACH {dsn} AS holocron (TYPE postgres, SCHEMA {schema})")

    [(count,)] = duck.execute(f"INSERT INTO {table} ({columns}) SELECT {selected} FROM {source}").fetchall()

    print(f"Indexed {count} objects", file=sys.stderr)

    return 0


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
