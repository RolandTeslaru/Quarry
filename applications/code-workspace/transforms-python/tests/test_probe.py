import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

from quarry.data_connection import Probe, Source, probe
from quarry.foundations import KeychainCredential

SRC = Path(__file__).resolve().parents[1] / "src"

SOURCE_RID = "ri.data-connection.main.source.01a22929-0000-7000-8000-000000000001"

PROBES = f"""
    import pyarrow as pa

    from quarry.data_connection import Source, probe

    @probe.using(source=Source("{SOURCE_RID}"))
    def explore(source):
        return [{{"schema": "public", "name": source.config["database"] + "_" + source.credential["user"]}}]

    @probe.using(source=Source("{SOURCE_RID}"))
    def preview(source, table, limit):
        return pa.table({{"id": list(range(limit)), "table": [table] * limit}})

    @probe.using(source=Source("{SOURCE_RID}"))
    def test(source):
        print("connecting")

        raise ConnectionError("password authentication failed")

    @probe.using(source=Source("{SOURCE_RID}"))
    def credentialless(source):
        return source.credential is None
"""


def run_probe(root: Path, name: str, arguments: dict, credential: dict | None = None) -> subprocess.CompletedProcess[str]:
    """`python -m quarry.data_connection.run` in the workspace's root, as Data Connection runs it: the request on stdin."""
    path = root / "src" / "connector" / "probe.py"
    path.parent.mkdir(parents=True, exist_ok=True)

    (root / "src" / "connector" / "__init__.py").write_text("")
    path.write_text(textwrap.dedent(PROBES))

    request = {
        "sources":   {
            SOURCE_RID: {
                "rid":        SOURCE_RID,
                "config":     {"database": "shop"},
                "credential": credential,
            },
        },
        "arguments": arguments,
    }

    return subprocess.run(
        [sys.executable, "-m", "quarry.data_connection.run", name],
        input=json.dumps(request),
        cwd=root,
        env={**os.environ, "PYTHONPATH": str(SRC)},
        capture_output=True,
        text=True,
        check=False,
    )


CREDENTIAL = {"rid": "ri.keychain.main.credential.x", "values": {"user": "reader"}}


def test_returns_the_probes_value_given_the_source_revealed(tmp_path):
    result = run_probe(tmp_path, "explore", {}, CREDENTIAL)

    assert result.returncode == 0, result.stdout
    assert json.loads(result.stdout) == {"result": [{"schema": "public", "name": "shop_reader"}]}


def test_a_table_comes_back_as_columns_with_quarrys_types_and_rows(tmp_path):
    result = run_probe(tmp_path, "preview", {"table": "orders", "limit": 2}, CREDENTIAL)

    assert json.loads(result.stdout) == {
        "result": {
            "columns": [{"name": "id", "type": "long"}, {"name": "table", "type": "string"}],
            "rows":    [[0, "orders"], [1, "orders"]],
        },
    }


def test_a_raised_error_is_the_answer_and_prints_stay_off_stdout(tmp_path):
    result = run_probe(tmp_path, "test", {}, CREDENTIAL)

    assert result.returncode == 1
    assert json.loads(result.stdout)["error"]["message"] == "password authentication failed"
    assert "connecting" in result.stderr


def test_a_source_without_a_credential_gets_none(tmp_path):
    result = run_probe(tmp_path, "credentialless", {}, None)

    assert json.loads(result.stdout) == {"result": True}


def test_fails_on_a_probe_the_workspace_doesnt_have(tmp_path):
    result = run_probe(tmp_path, "nope", {}, CREDENTIAL)

    assert result.returncode == 1
    assert "No probe named nope" in json.loads(result.stdout)["error"]["message"]


def test_a_probe_is_named_after_its_function():
    @probe.using(source=Source(SOURCE_RID))
    def explore(source):
        return []

    assert isinstance(explore, Probe)
    assert explore.name == "explore"
    assert explore.sources["source"].rid == SOURCE_RID


def test_a_probe_asks_only_sources():
    with pytest.raises(TypeError, match="must be a Source"):
        probe.using(source=KeychainCredential("ri.keychain.main.credential.01a22929-0000-7000-8000-000000000001"))
