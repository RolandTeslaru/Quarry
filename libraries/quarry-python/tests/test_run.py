import json
import os
import re
import subprocess
import sys
import textwrap
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from quarry.transforms import TransformOutput, run

SRC = Path(__file__).resolve().parents[1] / "src"

PIPELINE = """
    from quarry.transforms import Pipeline

    from sales import datasets

    pipeline = Pipeline()
    pipeline.discover_transforms(datasets)
"""


class Storage:
    """Object storage on a local port: keeps what's PUT, by path."""

    def __init__(self):
        files = self.files = {}

        class Handler(BaseHTTPRequestHandler):
            def do_PUT(self):
                files[self.path] = self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.end_headers()

            def log_message(self, *args):
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_port}"

        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def close(self):
        self._server.shutdown()


@pytest.fixture
def storage():
    storage = Storage()
    yield storage
    storage.close()


def run_job(root: Path, storage: Storage, name: str, body: str) -> tuple[subprocess.CompletedProcess[str], list[dict]]:
    """`python -m quarry.transforms.run` in the workspace's root, as its runner runs it: the handoff on stdin's first
    line, its messages on a pipe, each write-url request answered on stdin with a URL on the local storage."""
    transform = textwrap.indent(textwrap.dedent(body).strip(), "    ")
    files = {
        "src/sales/__init__.py": "",
        "src/sales/pipeline.py": textwrap.dedent(PIPELINE),
        "src/sales/datasets/__init__.py": "",
        "src/sales/datasets/orders.py": (
            "from quarry.transforms import Input, Output, transform\n\n"
            '@transform.using(raw=Input("/Sales/raw/orders"), out=Output("/Sales/clean/orders"))\n'
            f"def clean(raw, out):\n{transform}\n"
        ),
    }

    for file, contents in files.items():
        path = root / file
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(contents)

    part_0 = root / "part-0.parquet"
    part_1 = root / "part-1.parquet"

    pq.write_table(pa.table({"id": [1, 2]}), part_0)
    pq.write_table(pa.table({"id": [3]}), part_1)

    handoff = {
        "jobRid":      "ri.forge.main.job.x",
        "transform":   name,
        "inputs":      {
            "raw": {
                "rid":      "ri.catalog.main.dataset.raw",
                "sequence": 4,
                "files":    [str(part_0), str(part_1)],
                "schema":   None,
                "lastRun":  None,
            },
        },
        "outputs":     {
            "out": {
                "rid":       "ri.catalog.main.dataset.out",
                "directory": str(root / "out" / "out"),
            },
        },
        "credentials": {},
        "sources":     {},
    }

    read, write = os.pipe()
    stdout, stderr = root / "stdout", root / "stderr"

    with stdout.open("w") as out, stderr.open("w") as err:
        process = subprocess.Popen(
            [sys.executable, "-m", "quarry.transforms.run"],
            stdin=subprocess.PIPE,
            stdout=out,
            stderr=err,
            cwd=root,
            env={**os.environ, "PYTHONPATH": str(SRC), "QUARRY_EVENTS_FD": str(write)},
            pass_fds=(write,),
            text=True,
        )

    os.close(write)

    process.stdin.write(json.dumps(handoff) + "\n")
    process.stdin.flush()

    messages = []

    with os.fdopen(read) as lines:
        for line in lines:
            message = json.loads(line)
            messages.append(message)

            if message["type"] == "request":
                url = f"{storage.url}/{message['output']}/{message['file']}"

                process.stdin.write(json.dumps({"type": "response", "id": message["id"], "url": url}) + "\n")
                process.stdin.flush()

    process.stdin.close()

    result = subprocess.CompletedProcess(process.args, process.wait(), stdout.read_text(), stderr.read_text())

    return result, messages


def test_runs_the_transform_and_uploads_each_file_it_writes(tmp_path, storage):
    result, messages = run_job(tmp_path, storage, "sales.datasets.orders.clean", """
        print(f"rows {raw.polars(lazy=True).collect().height}")
        out.write_table(raw.polars(lazy=True))
    """)

    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines() == ["rows 3", "Ran sales.datasets.orders.clean"]

    # Named for this run: an append's parts mustn't take an earlier run's names.
    part = messages[0]["file"]
    uploaded = storage.files[f"/out/{part}"]

    assert re.fullmatch(r"part-0-[0-9a-f]{32}\.parquet", part)
    assert messages == [
        {"type": "request", "id": 1, "pattern": "write-url", "output": "out", "file": part},
        {"type": "event", "event": "file-uploaded", "output": "out", "file": part, "bytes": len(uploaded)},
    ]
    assert pq.read_table(pa.BufferReader(uploaded)).num_rows == 3
    assert list((tmp_path / "out" / "out").iterdir()) == []


def test_fails_when_an_output_isnt_written(tmp_path, storage):
    result, messages = run_job(tmp_path, storage, "sales.datasets.orders.clean", "pass")

    assert result.returncode == 1
    assert "sales.datasets.orders.clean didn't write out" in result.stderr
    assert messages == []


def test_fails_on_a_transform_the_commit_doesnt_have(tmp_path, storage):
    result, _ = run_job(tmp_path, storage, "sales.datasets.orders.gone", "pass")

    assert result.returncode == 1
    assert "No transform named sales.datasets.orders.gone at this commit" in result.stderr


class Uploads:
    """Stands in for the uploads thread: collects each complete part."""

    def __init__(self):
        self.parts = []

    def add(self, output, path):
        self.parts.append((output, path))


def test_rolls_an_output_into_several_files(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "FILE_BYTES", 1)                  # every batch starts a new file
    uploads = Uploads()
    write = run.file_writer("out", tmp_path, uploads)

    write(pa.table({"id": list(range(5))}).to_reader(max_chunksize=2))

    paths = [path for _, path in uploads.parts]
    run_id = paths[0].name.removeprefix("part-0-").removesuffix(".parquet")

    # One run's parts share its id.
    assert re.fullmatch(r"[0-9a-f]{32}", run_id)
    assert paths == [tmp_path / f"part-{index}-{run_id}.parquet" for index in range(3)]
    assert [pq.read_table(path).num_rows for path in paths] == [2, 2, 1]
    assert list(tmp_path.glob("*.tmp")) == []


def test_writes_an_empty_output_as_one_file_with_its_columns(tmp_path):
    uploads = Uploads()
    write = run.file_writer("out", tmp_path, uploads)

    write(pa.table({"id": pa.array([], pa.int64())}).to_reader())

    [(output, path)] = uploads.parts
    written = pq.read_table(path)

    assert output == "out"
    assert re.fullmatch(r"part-0-[0-9a-f]{32}\.parquet", path.name)
    assert written.num_rows == 0
    assert written.schema.names == ["id"]


def test_an_output_is_written_once():
    output = TransformOutput(
        rid="ri.catalog.main.dataset.out",
        writer=lambda reader: reader.read_all(),
        file_writer=lambda name, stream, size: None,
    )

    output.write_table(pa.table({"id": [1]}))

    with pytest.raises(RuntimeError, match="already written"):
        output.write_table(pa.table({"id": [2]}))
