# Forge — job runners

[Forge](forge.md) plans builds and owns job state. The [processor](../../applications/forge/microservice/src/services/run-job/run-job.processor.ts)
runs inside the server. It uses [Kubes](kubes.md) to start the pod and calls the application runner.

The [runtime type](../../libraries/shared/domain/Forge/Runtime/Config.ts) on a recipe selects the runner
and its optional job specification. The pod runs the commands issued by that runner.

## 1. The pieces

```mermaid
flowchart TB
    subgraph server["Server"]
        forge["<b>Forge</b><br/>plans the build, creates its jobs<br/>queues RunJob { jobRid, attempt }"]
        processor["<b>RunJobProcessor</b> (Forge)<br/>claims the job · makes its Kubes job<br/>renews the lease · finishes the job"]
        runner["<b>the type's runner</b><br/>@ForgeJobRunner, in its application<br/>execs · the handoff · StdioApp"]
        catalog["<b>Datasets</b><br/>signed URLs · transactions<br/>(DatasetsOutputMiddleware)"]
    end

    subgraph pod["Job pod (Kubes job, python-transforms image)"]
        python["<b>Python</b>, as transform<br/>quarry.transforms.run<br/>or quarry.holocron.generation"]
    end

    storage[("Storage")]

    forge -- "RunJob message" --> processor
    processor -- "claim, heartbeat, finish: in process" --> forge
    processor -- "the claim and the pod" --> runner
    runner -- "execs, and one stream" --> python
    runner -- "in process" --> catalog
    python -- "reads inputs, PUTs outputs: signed URLs" --> storage
```

| Runtime type | Runner | Its pod gets its code from | Runs |
|---|---|---|---|
| `code-workspace` | Code Workspace's `ForgeJobRunnerService` | a clone of the workspace at the recipe's commit | the transform: `quarry.transforms.run` |
| `data-connection` | Data Connection's `ForgeJobRunnerService` | the source type's connector template, the sync's file rendered in (`@ForgeJobSpec`) | the sync's transform: `quarry.transforms.run` |
| `holocron` | Holocron's `ForgeJobRunnerService` | the image: Quarry's own Python package | the generation: `quarry.holocron.generation` |

All three run in one image, `quarry/python-transforms` (`Images.PythonTransforms`, §5).

## 2. Forge's side: `RunJobProcessor`

`RunJobProcessor` (`applications/forge/microservice/src/services/run-job/`) takes `RunJob` messages from
`forge.run-job`, as many at once as the server has job slots (`FORGE_JOB_SLOTS`). For each attempt:

1. **Claim.** `ForgeService.claimJob` moves it from queued to running, pins its inputs, and mints the **job token**:
   the build's starter, scoped to the job's producer (read), each input at its declared action and outputs (write). Refused (null): the
   message is skipped.
2. **The Kubes job.** `Forge.Runtime.getJobSpec(recipe, tag)` gives the type's image at `QUARRY_IMAGE_TAG`, the
   recipe's compute as its limits, `/work` as its directory, the type's cache volume (`quarry-cache-forge-<type>`) at
   `/cache`, and a 24-hour lifetime. If the type has a `@ForgeJobSpec` method, what it returns (`files`, `setup`, `env`)
   is merged in, `env` key by key; Kubes writes the files and runs the setup before the job is handed over.
3. **The runner.** The type's `@ForgeJobRunner` method gets the claim and the Kubes job, and returns
   `{ status, failure }`. A type without one fails its job: "Nothing runs <type> jobs".
4. **Meanwhile,** the job's lease is renewed every 10 s; if the heartbeat says the job isn't running any more (its
   build canceled), the Kubes job is deleted, which ends the runner's execs.
5. **Finish.** The Kubes job is deleted, and `finishJob` records the outcome. Anything the runner threw fails the
   attempt with its message: one catch, in `handle`.

The [decorator contracts](../../applications/forge/microservice/src/services/run-job/forge-job-runner.decorator.ts)
define the arguments available to a runner. Nest discovery finds the decorated methods at startup.

| Method | Arguments in order | Result |
| --- | --- | --- |
| Optional `@ForgeJobSpec` | `claim: Forge.Job.Claim`, `principal: Principal.User` | Additional files, setup and environment |
| `@ForgeJobRunner` | `claim: Forge.Job.Claim`, `principal: Principal.User`, `kubesJob: Kubes.Job` | Attempt status and failure details |

The [Data Connection runner](../../applications/data-connection/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
implements both. Forge discovers the methods by runtime type without importing the runner's application.

## 3. A runner, end to end

Code Workspace's, building one transform (`ForgeJobRunnerService.handle`):

```mermaid
sequenceDiagram
    participant R as Runner (server)
    participant C as Datasets, Keychain (in process)
    participant P as Job pod
    participant O as Storage

    R->>P: exec: git clone (the job token, in this exec's env only)
    R->>P: exec: git checkout the recipe's commit
    R->>P: execs: Command.Setup (uv venv, uv sync --frozen), as transform
    R->>C: signed read URLs of the pinned inputs, credentials revealed
    R->>P: stream Command.Run, its stdin: the handoff (one line)
    C-->>R: DatasetsOutputMiddleware.start: the outputs' transactions opened
    P->>O: reads its inputs through the URLs
    loop each part it completes
        P-->>R: stdout: request write-url (output, file)
        R-->>P: stdin: response { url }
        P->>O: PUT the part
        P-->>R: stdout: event file-uploaded
        R->>C: the file registered on its output's transaction
    end
    P-->>R: exit 0
    R->>C: DatasetsOutputMiddleware.finish: committed
```

- **Setup steps are plain execs** (`this.exec`): the image's environment, a 10-minute timeout, and a non-zero exit
  fails the job with the step's stderr.
- **The handoff** (`Images.PythonTransforms.Handoff`) is gathered in the server, in `getHandoff`: each input at its
  pinned version as signed read URLs (and the last run's, for inputs that ask), each output's dataset, each credential
  revealed (`KeychainService.revealFromMap`). Code Workspace transforms that read sources get none yet.
- **The run is a stream** served by `StdioApp` (§4) with `DatasetsOutputMiddleware` (the outputs) and
  `StderrTailMiddleware` (the end of stderr, for a failure's message).

Data Connection's runner is the same run without the setup execs: its spec gives the template's files and
`Command.Setup`, and its handoff carries the source, revealed by `DataConnectionService.getJobConnection`. Holocron's
opens the generation before the run. Its handoff carries the generation's scoped login.
The pod must finish both index requests and exit successfully before promotion (§9).

## 4. `StdioApp` and its middlewares

`StdioApp` (`platform/kernel/infra/stdio/`) serves a process's stdio as Express serves HTTP. A **middleware**
(`StdioMiddleware`) is one concern of the run:

| Hook | When | |
|---|---|---|
| `start()` | before the app reads anything | open what the run needs (transactions) |
| `@StdioRequest(schema)` methods | a request on stdout with that pattern | its return is written back on stdin, with the request's `id` |
| `@StdioEvent(schema)` methods | an event on stdout with that name | nothing is written back |
| `stderr(line)` | each line printed on stderr | logs, a failure's tail |
| `finish(result)` | once the run ended: `{ exitCode }` or `{ error }` | always called on every middleware that started |

```ts
const app = new StdioApp(stream, [
    datasets.createDatasetsOutputMiddleware(principal, outputMapping, openings),
    stderr,                                                // new StderrTailMiddleware()
]);

app.write(handoff);                                        // one JSON line on the process's stdin

const exitCode = await app.listen();
```

- **Messages** are one JSON line each, in Stdio's envelopes (`libraries/shared/domain/Stdio/Stdio.ts`):
  `{ type: "request", id, pattern, … }`, `{ type: "response", id, … }`, `{ type: "event", event, … }`. A domain
  extends them with its fields: `Dataset.DatasetsOutput` (`write-url` and its response, `file-uploaded`).
- **A message no middleware handles** breaks the run, as does a middleware throwing: the stream is closed, every
  started middleware is finished with `{ error }`, then the error is thrown.
- **What a process sent before `listen`** waits in the stream: a request made before the middlewares started is
  answered once they have.
- **stderr** is read from the moment the app is made, and also goes to the server's own log.

[DatasetsOutputMiddleware](../../applications/datasets/microservice/src/services/transaction/datasets-output.middleware.ts)
opens a leased [Catalog transaction](catalog.md) per dataset and renews the batch every ten seconds.
A `write-url` request returns a signed PUT URL. A `file-uploaded` message registers the completed file.
The [file contract](../../libraries/shared/domain/Dataset/DatasetsOutput.ts) supports Parquet, CSV and
JSON file names. On exit zero, Datasets commits the batch with its views and events. The middleware
aborts any transactions still open.

## 5. Images

An image is described by a namespace in `Images` (`libraries/shared/domain/Images/`): its name, its layout, its
processes' environment, and its instructions. Every image is tagged `QUARRY_IMAGE_TAG`, the server's release
(`dev` locally); `npm run build:<name>` builds `images/<name>/Dockerfile`.

| Image | Namespace | What's in it | Runs |
|---|---|---|---|
| `quarry/python-transforms` | `Images.PythonTransforms` | Python, uv, git, Quarry's Python package (`libraries/quarry-python`), DuckDB's postgres extension | every Forge job; Data Connection's probes |
| `quarry/code-workspace-ide` | `Images.CodeWorkspaceIDE` | openvscode-server, the same Python package, the Quarry extension, the sessions' and checks' setup scripts | IDE sessions, check runs |

`Images.PythonTransforms`:

- **Layout:** `/work` the job's directory; the project in `/work/code` (`CODE`: a checkout, or a template's files,
  placed by `getCodeFiles`); its venv in `/work/venv`; uv's cache on `/cache`.
- **`ENV`:** `transform`'s home, uv's cache and venv, the image's Python, git never prompting.
- **`Command.Setup`:** `uv venv --system-site-packages`, then `uv sync --frozen --no-dev`: the project's own locked
  packages, on top of the image's.
- **`Command.Run`:** `quarry.transforms.run` from the project, its handoff on stdin; its requests and events alone on
  stdout (`QUARRY_EVENTS_FD=3 … 3>&1 1>&2`), everything else it prints on stderr.
- **`USER_ID`:** setup and run drop from root to `transform` (uid 1001) with `setpriv`.

Code reaches a job one of three ways:

1. **Baked into the image**, for Quarry's own code: `quarry.transforms`, `quarry.holocron.generation`. Changing it
   means rebuilding the image.
2. **Cloned at run time**, for a user's code that changes per commit: a Code Workspace transform.
3. **Written in as files**, for Quarry's code rendered per instance: a connector template with a sync's file
   (`RepositoryTemplate`, `libraries/shared/server/repository-template.ts`).

## 6. Who holds which token

The **job token never enters the pod**, with one exception: the clone's exec gets it in its own environment, as git's
`http.extraHeader`. Everything else that needs it — signed URLs, credentials, sources, transactions — is done in the
server, as the token's principal (`IdentityService.verifyUserToken`). Python gets only what its handoff and its
answers hand it: signed URLs for its own pinned inputs and its own output files, and the revealed credentials and
sources its transform declares.

Inside the pod, root keeps only `SETUID` and `SETGID` (Kubes drops every other capability), and the project's code —
`uv sync`, which can run a package's build, and the transform — runs as `transform`, which has none.

| Where | Acts as |
|---|---|
| a build job | the build's starter, scoped to the job (`quarry_scope`: producer read, declared input actions, output write) |
| a preview (IDE) | the session's user |
| a check run | the pusher |

## 7. Reading inputs

The workspace runner supplies signed URLs for the files at the job's pinned input versions.
[TransformInput](../../libraries/quarry-python/src/quarry/transforms/io.py) exposes the files directly
or reads them using the version's schema. The Parquet path uses lazy scans, the CSV path uses the
schema's reader settings and the JSON path uses DuckDB. Projection and filtering can reduce how much
Parquet data a query reads. Each job opens its own inputs.

## 8. Streaming and memory

The transform's memory budget comes from the recipe. A lazy Polars frame reaches the writer through
`collect_batches`, and a DuckDB relation through `to_arrow_reader`. Materializing a full frame before
calling the writer can still exhaust the pod's memory. For JSON inputs, `polars(lazy=True)` materializes a Polars
frame before returning a lazy wrapper. `ctx.duckdb()` instead registers a view over `read_json`.

## 9. Writing outputs

`TransformOutput.write_table(data)` (`quarry.transforms.run`) writes **rolling Parquet files** of about 256 MB into
the output's folder, streaming: a LazyFrame through its batches, a DuckDB relation through `to_arrow_reader`. A file is
written as `.tmp`, closed, renamed, then handed to the **upload thread**, while the transform writes the next:

1. it asks the server for the file's URL (`write-url`, on stdout) and reads the answer (stdin);
2. `PUT`s the file straight to storage;
3. says `file-uploaded`, with its size; the server registers it (`DatasetsOutputMiddleware`);
4. deletes the uploaded part. Completed parts can accumulate on disk when writing outpaces the
   [upload thread](../../libraries/quarry-python/src/quarry/transforms/run.py).

The first failed upload skips the rest and fails the run. An output the transform didn't write fails it too; an
output with no rows is still one file, with its columns. Datasets checks that each Parquet part has the same column names.
Raw files use `write_file` and stream directly to a signed URL. They do not use the Parquet part writer.

**A Holocron generation** runs two commands in the same Forge pod, with the same temporary login.
The [Python entry point](../../libraries/quarry-python/src/quarry/holocron/generation.py) receives the
handoff on stdin. It loads the merged dataset through DuckDB and calls `objects.populate_generation_search()`
on the index database. The command exits before the runner chooses graph inputs.

On success, [GenerationMiddleware](../../applications/holocron/microservice/src/services/forge-job-runner/generation.middleware.ts)
takes the graph lock and registers the component using the recipe's object type and the current live
neighbors. The runner executes `python -m quarry.holocron.generation graph` with the connection on stdin.
This command calls `objects.build_generation_graph()` at `READ COMMITTED`. Neither command sends
indexing requests over stdio. Storage verifies readiness before publishing the generation.

Deploy the server and Python transforms image together. A failed command or missing index aborts
the generation and leaves the previous one live.

**Not chosen:** signing every part's URL upfront (nobody knows how many parts there'll be), and streaming bytes
straight into a multipart upload (a URL per part, fiddly retries, and it only saves the local disk).

## 10. Previews

The IDE's Preview and transform list don't involve Forge. The Quarry extension, in the session's pod, spawns
`.venv/bin/python -m quarry.transforms.preview` from the working copy (`--list`, or `<transform> --rows 1000`), with
the session's token: Python fetches samples of the inputs from the API itself, runs the transform, and prints one JSON
result. Cancelling kills it. See [code-workspaces/preview.md](code-workspaces/preview.md).

## 11. Open questions

- **Failure handling** is base logic only. The lease and transaction renewals have no catch, and the server has no
  `unhandledRejection` handler, so a failed renewal takes the server down. A pod left by a server restart lives until
  its lifetime ends.
- **Signed URL lifetime:** 12 hours (`PASS_TTL_SECONDS`) against a 24-hour job.
- **Sources in Code Workspace transforms** are given as `{}`: Code Workspace can't reach Data Connection without an
  import cycle.
- **A sync's template version** is recorded on its recipe but not checked: a job renders the template as it is in the
  repository now.
- **Logs:** a job's stderr reaches the server's log and the failure's tail; nothing archives it (`forge.job.log_key`)
  or shows it live.
- **Network access** depends on the selected cluster and its policies. Check reachability from the pod
  to the required endpoints when changing clusters.
