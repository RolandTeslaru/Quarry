# Python transforms

A transform is a Python function with named inputs and outputs. A [code workspace](code-workspaces/README.md)
contains the repository, dependencies and checks. [Forge](forge.md) coordinates builds of the resources
those functions produce.

## 1. Model

Declare dependencies with `@transform.using`. A [Pipeline](../../libraries/quarry-python/src/quarry/transforms/api.py)
collects transforms explicitly or discovers them in Python packages. The workspace's `pipeline.py` is the
entry point for discovery. A transform may produce multiple datasets in one job.

## 2. The Python API

| Declaration or value | What the function receives |
| --- | --- |
| `Input(ref)` | A `TransformInput` with the resolved RID, sequence and files |
| `Input(ref, last_run=True)` | Also exposes `last_run` when the prior job's input version is available |
| `Output(ref)` | A `TransformOutput` that accepts a table or named files |
| `KeychainCredential` | Credential values revealed for the operation, subject to write access |
| Optional first parameter `ctx` | A `TransformContext` with logging, job identity and a DuckDB context |

A dataset reference is a RID or an absolute Library path. A path is resolved during publication.
The [I/O API](../../libraries/quarry-python/src/quarry/transforms/io.py) offers `polars()`,
`polars(lazy=True)`, `arrow()` and `pandas()` with the optional pandas dependency. `ctx.duckdb()`
registers inputs as views named for their parameters. Use `files()` for file-level access.

Use `write_table` once for a table. The runtime writes Parquet parts. Alternatively, `write_file`
accepts a name, binary stream and size per file. The [output contract](../../libraries/shared/domain/Dataset/DatasetsOutput.ts)
restricts names and formats. Use one output mode per output. Raw file writes require a build.
[Preview](../../libraries/quarry-python/src/quarry/transforms/preview.py) accepts table results only.

## 3. Workspaces and templates

The [Python template](../../repository-templates/python-transforms) supplies the project structure,
`pyproject.toml`, tests and `quarry-ci.yml`. Use `uv add` for dependencies and commit the project file
and lockfile together. The IDE and runtime images include the Quarry package.

## 4. Checks

The [manifest](../../libraries/quarry-python/src/quarry/transforms/manifest.py) describes transforms,
their resource references, requested compute and previous-run inputs. The server validates it and
publishes recipes after checks pass. See [check runs](code-workspaces/checks.md).

## 5. Builds

The [Build command](../../applications/code-workspace/vscode-extension/src/features/build.ts) pushes the
current commit, waits for its checks and requests a build of the selected transform's outputs.
Uncommitted edits are excluded. The [runner](../../applications/code-workspace/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
checks out the published commit and supplies signed reads of the pinned inputs. The [Python runtime](../../libraries/quarry-python/src/quarry/transforms/run.py)
uploads output parts, and the server publishes the versions together.

The manifest supports `Source` declarations. The current workspace runner sends an empty `sources` map
and preview rejects a transform that reads a source. Use [Data Connection](data-connection.md) to sync
a source to a dataset first. Its own runner supplies a revealed source to the connector transform.

## 6. Sessions and preview

[Preview](code-workspaces/preview.md) executes saved working-copy code in the IDE session against
samples. It returns results to the preview panel without committing output datasets. The
[extension](code-workspaces/extension.md) also handles workspace commands and the resource picker.
