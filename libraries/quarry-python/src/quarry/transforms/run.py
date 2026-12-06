"""One transform, as a Forge job runs it (docs/design/forge-runtimes.md).

    python -m quarry.transforms.run < job.json

Run by the runtime, as the transform user, in the workspace's checkout at the
recipe's commit. The job, on stdin, names the transform; gives each input parameter
its pinned version's files as signed URLs, with the dataset's schema (how to
read them, for CSV); each output parameter a folder to write into; and each
credential parameter its values, revealed by the runtime with the job's token; and
each source parameter its config and credential, which Data Connection gives the job.

Its handoff is stdin's first line; stdin then carries the answers to its requests.
It asks and announces on the file descriptor named by QUARRY_EVENTS_FD, one JSON
line each, in Stdio's envelopes (Images.PythonTransforms.Stdout).

A table output is written as Parquet files of about FILE_BYTES. Once one is
complete, a thread asks for its write URL, PUTs it straight to storage, announces
it (file-uploaded) and deletes it, while the transform writes the next. A raw
file (write_file) is uploaded the same way, from its stream, before the call
returns. Exits 1, with the reason on stderr, if anything fails or an output isn't
written.
"""

from __future__ import annotations

import json
import logging
import os
import queue
import sys
import threading
import urllib.request
import uuid
from pathlib import Path
from typing import BinaryIO, TextIO

import pyarrow as pa
import pyarrow.parquet as pq

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from .io import TransformContext, TransformInput, TransformOutput
from .preview import load_pipeline

# About how big a file grows before the next starts: big to read, small enough to upload while the next is written.
FILE_BYTES = 256 * 1024 * 1024


def main() -> int:
    job = json.loads(sys.stdin.readline())
    server = Server(os.fdopen(int(os.environ["QUARRY_EVENTS_FD"]), "w"))
    uploads = Uploads(server)
    pipeline = load_pipeline(Path.cwd())
    candidate = pipeline.transforms.get(job["transform"])

    if candidate is None:
        print(f"No transform named {job['transform']} at this commit", file=sys.stderr)

        return 1

    inputs = {name: read_input(job["inputs"][name]) for name in candidate.inputs}
    outputs = {}

    for name in candidate.outputs:
        directory = Path(job["outputs"][name]["directory"])

        outputs[name] = TransformOutput(
            rid=job["outputs"][name]["rid"],
            writer=file_writer(name, directory, uploads),
            file_writer=raw_file_writer(name, server),
        )

    credentials = {
        name: RevealedCredential(rid=job["credentials"][name]["rid"], values=job["credentials"][name]["values"])
        for name in candidate.credentials
    }

    sources = {name: reveal_source(job["sources"][name]) for name in candidate.sources}

    arguments = {**inputs, **outputs, **credentials, **sources}

    if candidate.takes_context:
        logging.basicConfig(stream=sys.stderr, level=logging.INFO, format="%(message)s")

        arguments["ctx"] = TransformContext(inputs=inputs, job_rid=job["jobRid"], log=logging.getLogger(candidate.name))

    candidate.function(**arguments)

    failure = uploads.finish()

    if failure is not None:
        print(failure, file=sys.stderr)

        return 1

    unwritten = [name for name, output in outputs.items() if not output.written]

    if unwritten:
        print(f"{candidate.name} didn't write {', '.join(unwritten)}", file=sys.stderr)

        return 1

    print(f"Ran {candidate.name}")

    return 0


def read_input(declared: dict) -> TransformInput:
    """One input as the job handoff gives it: its pinned version, and the last run's if it asked for it."""
    last_run = declared.get("lastRun")

    return TransformInput(
        rid=declared["rid"],
        sequence=declared["sequence"],
        files=declared["files"],
        schema=declared["schema"],
        last_run=None if last_run is None else TransformInput(
            rid=declared["rid"],
            sequence=last_run["sequence"],
            files=last_run["files"],
            schema=last_run["schema"],
        ),
    )


def reveal_source(declared: dict) -> RevealedSource:
    """One source as the job handoff gives it: its config, and its credential's values if it takes one."""
    credential = declared["credential"]

    return RevealedSource(
        rid=declared["rid"],
        config=declared["config"],
        credential=None if credential is None else RevealedCredential(rid=credential["rid"], values=credential["values"]),
    )


def file_writer(output: str, directory: Path, uploads: Uploads):
    """An output's stream as Parquet files of about FILE_BYTES: at least one, so even an empty output has a schema.
    Named part-0-<run>.parquet, part-1-<run>.parquet, …: the dataset keeps a job's names, so an append's parts must
    differ from every earlier run's."""
    run = uuid.uuid4().hex

    def write(reader: pa.RecordBatchReader) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        part: Part | None = None
        written = 0

        for batch in reader:
            if part is None:
                part = Part(output, directory / f"part-{written}-{run}.parquet", reader.schema, uploads)

            part.writer.write_batch(batch)

            if part.sink.tell() >= FILE_BYTES:
                part.finish()
                part = None
                written += 1

        # The last file, or — for an output with no rows — one empty file with its columns.
        if part is None and written == 0:
            part = Part(output, directory / f"part-0-{run}.parquet", reader.schema, uploads)

        if part is not None:
            part.finish()

    return write


def raw_file_writer(output: str, server: Server):
    """An output's raw files, each uploaded from its stream as the transform hands it over."""

    def write(name: str, stream: BinaryIO, size: int) -> None:
        upload(server, output, name, stream, size)

    return write


class Part:
    """One file being written: `.tmp` until complete, then renamed and handed to the uploads, so none goes half-done."""

    def __init__(self, output: str, path: Path, schema: pa.Schema, uploads: Uploads):
        self.output = output
        self.path = path
        self.sink = open(self.path.with_suffix(".parquet.tmp"), "wb")
        self.writer = pq.ParquetWriter(self.sink, schema)
        self._uploads = uploads

    def finish(self) -> None:
        self.writer.close()
        self.sink.close()

        self.path.with_suffix(".parquet.tmp").rename(self.path)

        self._uploads.add(self.output, self.path)


class Server:
    """Whoever runs the transform: asked and told on the messages fd, answering on stdin. One request at a time, so
    the next line on stdin is always its answer: the uploads thread and the transform's own write_file take turns."""

    def __init__(self, messages: TextIO):
        self._messages = messages
        self._next_id = 0
        self._turn = threading.RLock()

    def request(self, pattern: str, **fields) -> dict:
        with self._turn:
            self._next_id += 1

            self.send({"type": "request", "id": self._next_id, "pattern": pattern, **fields})

            answer = json.loads(sys.stdin.readline())

        if answer["type"] == "error":
            raise RuntimeError(answer["message"])

        return answer

    def send(self, message: dict) -> None:
        with self._turn:
            self._messages.write(json.dumps(message) + "\n")
            self._messages.flush()


class Uploads:
    """Each complete part, uploaded by one thread while the transform writes the next: its URL asked for, PUT straight
    to storage, announced, then deleted, so the disk holds a part or two. The first failure skips the rest."""

    def __init__(self, server: Server):
        self._server = server
        self._parts: queue.Queue[tuple[str, Path] | None] = queue.Queue()
        self._failure: str | None = None
        self._thread = threading.Thread(target=self._upload_all, daemon=True)
        self._thread.start()

    def add(self, output: str, path: Path) -> None:
        self._parts.put((output, path))

    def finish(self) -> str | None:
        """Waits for the last upload. The first failure, or None."""
        self._parts.put(None)
        self._thread.join()

        return self._failure

    def _upload_all(self) -> None:
        while (part := self._parts.get()) is not None:
            if self._failure is not None:
                continue

            try:
                self._upload(*part)
            except Exception as error:
                self._failure = f"Uploading {part[1].name} failed: {error}"

    def _upload(self, output: str, path: Path) -> None:
        with path.open("rb") as body:
            upload(self._server, output, path.name, body, path.stat().st_size)

        path.unlink()


def upload(server: Server, output: str, name: str, body: BinaryIO, size: int) -> None:
    """One file of an output: its write URL asked for, PUT straight to storage, then announced."""
    answer = server.request("write-url", output=output, file=name)

    put = urllib.request.Request(answer["url"], data=body, method="PUT", headers={"Content-Length": str(size)})

    urllib.request.urlopen(put).close()

    server.send({"type": "event", "event": "file-uploaded", "output": output, "file": name, "bytes": size})


if __name__ == "__main__":
    sys.exit(main())
