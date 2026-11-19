"""An object type's objects as they are now: its backing dataset with every edit applied (docs/design/edit-store.md §5).

Run in full each time: the backing dataset as it is now, plus every edit ever drained into the edits dataset, gives
the merged dataset, one row per object, its columns the object type's properties by API name. By edit kind, applied
in sequence order:

    create  the object, with the properties it's given: a row of its own, replacing one the backing dataset has.
    modify  only the properties it names: one set to null is emptied, one left out keeps its value. No such object:
            nothing.
    delete  the object gone, though its row may still be in the backing dataset.

An edit appears once however often it was appended: a drain that crashed before deleting from the queue appends its
edits again, under the same RIDs.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Literal

import polars as pl
from quarry.transforms import TransformInput, TransformOutput

Kind = Literal["create", "modify", "delete"]


@dataclass
class ObjectEdits:
    """What an object's edits add up to: one kind, and the properties they set."""

    kind: Kind
    properties: dict[str, Any] = field(default_factory=dict)


def run(
    backing: TransformInput,
    edits: TransformInput,
    merged: TransformOutput,
    primary_key: str,
    properties: dict[str, str],
) -> None:
    objects = read_objects(backing, properties)
    folded = fold(read_edits(edits))

    merged.write_table(apply(objects, folded, primary_key))


def read_objects(backing: TransformInput, properties: dict[str, str]) -> pl.DataFrame:
    """The backing dataset's rows, as properties: each mapped column under its property's API name, nothing else."""
    columns = [pl.col(column).alias(api_name) for api_name, column in properties.items()]

    return backing.polars().select(columns)


def read_edits(edits: TransformInput) -> list[dict[str, Any]]:
    """Every edit, each once, in sequence order. An edits dataset with nothing appended yet has no files."""
    if not edits.files():
        return []

    rows = edits.polars().unique(subset="rid", keep="first").sort("sequence", "primaryKey")

    return [
        {"primaryKey": row["primaryKey"], "kind": row["kind"], "properties": json.loads(row["properties"])}
        for row in rows.iter_rows(named=True)
    ]


def fold(edits: list[dict[str, Any]]) -> dict[str, ObjectEdits]:
    """Each object's edits, in order, as one: what applying them one by one would leave."""
    folded: dict[str, ObjectEdits] = {}

    for edit in edits:
        key = edit["primaryKey"]
        earlier = folded.get(key)

        if edit["kind"] == "create":
            folded[key] = ObjectEdits("create", dict(edit["properties"]))

        elif edit["kind"] == "delete":
            folded[key] = ObjectEdits("delete")

        elif earlier is None:
            folded[key] = ObjectEdits("modify", dict(edit["properties"]))

        # A modify after a delete finds no object: nothing.
        elif earlier.kind != "delete":
            earlier.properties.update(edit["properties"])

    return folded


def apply(objects: pl.DataFrame, folded: dict[str, ObjectEdits], primary_key: str) -> pl.DataFrame:
    """The objects with their edits: deleted and created ones out, created ones back in whole, modified ones changed."""
    created = {key: edits for key, edits in folded.items() if edits.kind == "create"}
    modified = {key: edits for key, edits in folded.items() if edits.kind == "modify"}
    replaced = [key for key, edits in folded.items() if edits.kind != "modify"]

    # Keys are compared as text: an edit names its object by its primary key's value as text (Ontology.Object.PK).
    key = pl.col(primary_key).cast(pl.Utf8)

    kept = objects.filter(~key.is_in(replaced))
    changed = set_properties(kept, modified, primary_key)

    return pl.concat([changed, get_created_rows(objects.schema, created)], how="vertical")


def set_properties(objects: pl.DataFrame, modified: dict[str, ObjectEdits], primary_key: str) -> pl.DataFrame:
    """Each modified object's named properties set, one property at a time; objects not there are left out."""
    key = pl.col(primary_key).cast(pl.Utf8)

    for column, dtype in objects.schema.items():
        if column == primary_key:
            continue

        updates = {object_key: edits.properties[column] for object_key, edits in modified.items() if column in edits.properties}

        if not updates:
            continue

        values = pl.DataFrame({
            "_key": list(updates.keys()),
            "_value": to_column(list(updates.values()), dtype),
        })

        objects = (
            objects
            .with_columns(_key=key)
            .join(values, on="_key", how="left")
            .with_columns(pl.when(pl.col("_key").is_in(list(updates.keys()))).then(pl.col("_value")).otherwise(pl.col(column)).alias(column))
            .drop("_key", "_value")
        )

    return objects


def get_created_rows(schema: pl.Schema, created: dict[str, ObjectEdits]) -> pl.DataFrame:
    """A row per created object, in the objects' columns: a property its create didn't give is null."""
    columns = {
        column: to_column([edits.properties.get(column) for edits in created.values()], dtype)
        for column, dtype in schema.items()
    }

    return pl.DataFrame(columns, schema=schema)


def to_column(values: list[Any], dtype: pl.DataType) -> pl.Series:
    """Edit values as a column of the property's type: dates and timestamps come as ISO text, the rest as JSON values."""
    if dtype == pl.Date:
        return pl.Series(values, dtype=pl.Utf8).str.to_date()

    if isinstance(dtype, pl.Datetime):
        return pl.Series(values, dtype=pl.Utf8).str.to_datetime(time_zone=dtype.time_zone).cast(dtype)

    return pl.Series(values).cast(dtype)
