"""One probe, as Data Connection runs it while a user waits (docs/design/data-connection.md §6).

    python -m quarry.data_connection.run <probe> < request.json

Run in the workspace's root, at its `main`. The request on stdin gives each source the probe asks, revealed, by RID
(`sources`), and the probe's `arguments`. Prints one JSON object to stdout: {"result": …}, or {"error": …} with exit
code 1. A table comes back as its columns, with Quarry's types, and its rows. The probe's own prints go to stderr.
"""

from __future__ import annotations

import argparse
import contextlib
import importlib
import json
import sys
import traceback
from pathlib import Path
from typing import Any

import pyarrow as pa

from quarry.transforms.preview import column_type, json_value
from quarry.transforms.run import reveal_source

from .probes import Probe


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m quarry.data_connection.run")
    parser.add_argument("probe", help="the probe's function name in src/<package>/probe.py")
    arguments = parser.parse_args()

    request = json.load(sys.stdin)

    try:
        result = run(load_probes(Path.cwd()), arguments.probe, request)
    except Exception as error:
        print(json.dumps({"error": {"message": str(error), "traceback": traceback.format_exc()}}))

        return 1

    print(json.dumps({"result": result}, default=json_value))

    return 0


def run(probes: dict[str, Probe], name: str, request: dict[str, Any]) -> Any:
    candidate = probes.get(name)

    if candidate is None:
        raise KeyError(f"No probe named {name}")

    sources = {
        parameter: reveal_source(request["sources"][declared.rid])
        for parameter, declared in candidate.sources.items()
    }

    # stdout carries the answer only.
    with contextlib.redirect_stdout(sys.stderr):
        result = candidate.function(**sources, **request["arguments"])

    if isinstance(result, pa.Table):
        return table_result(result)

    return result


def load_probes(root: Path) -> dict[str, Probe]:
    """The probes in `src/<package>/probe.py`, by function name."""
    candidates = sorted((root / "src").glob("*/probe.py"))

    if not candidates:
        raise FileNotFoundError("No src/<package>/probe.py in this workspace")

    sys.path.insert(0, str(root / "src"))

    module = importlib.import_module(f"{candidates[0].parent.name}.probe")

    return {value.name: value for value in vars(module).values() if isinstance(value, Probe)}


# As DataConnection.Source.TablePreview: columns with Quarry's types, one list per row in column order.
def table_result(table: pa.Table) -> dict[str, Any]:
    columns = [{"name": field.name, "type": column_type(field.type)} for field in table.schema]
    rows    = [list(row.values()) for row in table.to_pylist()]

    return {"columns": columns, "rows": rows}


if __name__ == "__main__":
    sys.exit(main())
