# Forge — Runtimes and delegates

_Design, 2026-10-29. **Built** (§8): phases 1–2 on 2026-10-29 — the contract, the stdio transport, the code-workspace runtime and its image, the ForgeAgent running jobs in containers, the job token, cloning and installing; phases 3–5 on 2026-10-30 — reading inputs through signed read URLs (Parquet and CSV), writing outputs through signed write URLs (committed with the job), and the IDE's preview and transform list on the same runtime, in the session's container. The check worker's manifest still runs `manifest.py` directly. **Since 2026-12-02** the server runs jobs itself: `RunJobProcessor` (Forge, `services/run-job/`) runs each in a Kubes job ([kubes.md](kubes.md)) and talks to the runtime over the exec's stdio; the ForgeAgent and Data Connection's runtime are gone._

A **runtime** is what does a Quarry application's compute. Every application that produces recipes has one: Code Workspaces first, later Pipeline Builder and Data Connection. It runs inside a container, takes instructions over stdio, and is the one interface for everything that wants that application's compute — the server running a build job, the IDE running a preview.

## 1. The pieces

```mermaid
flowchart TB
    subgraph server["Server"]
        forge["<b>Forge</b><br/>plans the build, creates the jobs<br/>queues RunJob { jobRid, attempt }<br/>at claim: pins the inputs, mints the job token"]
    end

    subgraph machine["Server and its cluster"]
        agent["<b>RunJobProcessor</b><br/>picks a job when a slot is free<br/>image = Forge.Runtime.IMAGES of the type<br/>a Kubes job, limits from recipe.compute<br/>heartbeats, deletes the pod on cancel"]
        cache[("cache volume<br/>per runtime type, at /cache")]

        subgraph container["Job pod"]
            runtime["<b>runtime</b><br/>Nest microservice<br/>receives run { job, token }"]
            work["<b>the work</b><br/>code-workspace: spawns Python<br/>holocron: its generation merge"]
        end
    end

    storage[("Storage")]

    forge -- "RunJob message" --> agent
    agent -- "claim / heartbeat / finish, in process" --> forge
    agent -- "exec stdin / stdout" --> runtime
    cache -. "mounted" .- container
    runtime --> work
    runtime -- "job token: input URLs, uploads, register files" --> forge
    work -- "reads and writes Parquet via presigned URLs" --> storage
```

| Application | `recipe.runtime.type` | Runtime image | Does the work |
|---|---|---|---|
| Code Workspaces | `code-workspace` | `quarry/code-workspace-runtime` | spawns Python (`quarry.transforms`) per operation |
| Ontology (Holocron) | `holocron` | `quarry/holocron-runtime` | itself: an object type's next generation |

Forge never knows a runtime's details. It plans, pins, locks, commits and aborts; the runtime is the application's.

### Runtime images

A recipe's `runtime` names the runtime that runs it (`type`) and holds what that runtime needs — for a workspace, `{ type: 'code-workspace', workspaceRid, commit, transform }`. `Forge.Runtime` has one map from type to image, and nothing else per application:

```ts
export const IMAGES: Record<Config["type"], string> = {
    "code-workspace": "quarry/code-workspace-runtime",
    "holocron":       "quarry/holocron-runtime",
}   // tagged FORGE_RUNTIME_TAG, the server's release
```

Everything else is the same for every runtime, so `RunJobProcessor` does it once: create the Kubes job (`Forge.Runtime.getJobSpec`: limits from `recipe.compute`, the runtime type's **cache volume** `quarry-cache-forge-<type>` at `/cache`), exec the runtime and stream it, send `run` on its stdin, log its `log` events, renew the lease on a timer, delete the pod on stop, turn the response into `finish`. A runtime uses `/cache` or ignores it — the code-workspace runtime keeps its uv cache there.

A new application adds one entry to the map and builds its runtime image; it writes no job-running code. An unknown type throws, and the job fails. If per-lock environment images come back, the value becomes a function of the recipe.

## 2. A job, end to end

```mermaid
sequenceDiagram
    participant S as Forge (server)
    participant Q as Queue (forge.run-job)
    participant A as RunJobProcessor (server)
    participant R as Runtime (job pod, root)
    participant P as Child process (as transform)
    participant O as Storage

    S->>Q: RunJob { jobRid, attempt }
    Q->>A: message (a slot is free)
    A->>S: claimJob(rid, attempt)
    S-->>A: job, recipe, pinned inputs, job token
    A->>R: Kubes job (limits from recipe.compute), then exec the runtime, streamed
    R-->>A: stdout: ready
    A->>R: stdin: run { job, recipe, token }
    R->>S: git clone /api/git/workspace.git at recipe.runtime.commit (token)
    Note over R: the checkout stays root's, readable by transform
    R->>P: spawn uv venv + uv sync --frozen (venv in transform's home, /cache)
    R->>S: GET jobs/:rid/signed-input-urls (token)
    S-->>R: presigned GET URLs for the pinned files
    R->>P: spawn python run job.json (URLs, scratch dir, no token)
    P->>O: range GETs (footers, needed column chunks)
    P->>P: transform, rolling Parquet files in /scratch/out
    loop each finished file
        P-->>R: fd 3: file-ready
        R->>S: signed output URL, then register the file (token)
        R->>O: PUT the file, while Python writes the next
    end
    P-->>R: exit 0
    R-->>A: stdout: response { status: succeeded }
    A->>R: closes stdin, the runtime exits, the job's pod is deleted
    A->>S: finishJob(rid, outcome)
    S->>S: commitBatch: the outputs become new versions
```

The message on the queue never carries the job or a credential: only `{ jobRid, attempt }`. Everything else comes from `claim` — the processor claims the job and Forge grants it (scheduled → running, once per attempt) — when the inputs get pinned, and when the token is minted. A credential never waits in Redis.

## 3. Runtimes

### A Nest microservice over stdio

Every process has three pipes: **stdin** (input), **stdout** (output) and **stderr** (logs). Whoever starts a process holds its pipes: what the parent writes into the child's stdin, the child reads; what the child prints, the parent reads.

```mermaid
sequenceDiagram
    participant P as Parent (RunJobProcessor through an exec, or the extension)
    participant R as Child (the runtime)
    P->>R: stdin pipe: child.stdin.write(message), read by process.stdin
    R-->>P: stdout pipe: process.stdout.write(reply), read by child.stdout.on('data')
    Note right of R: stderr: the runtime's own logs
```

So the runtime needs no HTTP server and no port. It's a Nest microservice with a **custom transport** (Nest ships TCP, Redis, NATS, MQTT, RabbitMQ, Kafka and gRPC, and supports custom ones):

- **`Stdio`** (`libraries/shared/domain/Stdio/Stdio.ts`) is the base, as `Realtime` is for events over Redis: `Stdio.Request.Base`, `Stdio.Response.Base`, `Stdio.Error`, `Stdio.Event` (`Ready`, `Log` — the transport's own), `Stdio.FromProcess`, `Stdio.PROTOCOL`, and `Stdio.Payload<M>` — a message without its envelope (`type`, `id`, `pattern`): what a handler returns and a caller passes.
- **A domain's calls extend it.** `Forge.Runtime.Run` (`libraries/shared/domain/Forge/Runtime.ts`) is `Stdio.Request.Base.extend({ pattern: z.literal("run"), job, recipe })` and `Stdio.Response.Base.extend({ status, failure })` — fields directly on the message, as a domain's events sit on `Realtime.Event.Base`, so no `data` wrapper. A domain's fields never use the envelope's names (`type`, `id`, `pattern`, `event`). Code Workspaces' `describe` and `preview` will extend it the same way. `Forge.Recipe.Runtime` says which runtime a recipe uses; `Forge.Runtime` is what Forge asks of one.
- **`StdioServer`** (`@quarry/shared/server/stdio/stdio-server`), in the runtime: a `CustomTransportStrategy`, given the request schemas the runtime serves (`new StdioServer('code-workspace', [Forge.Runtime.Run.Request])`). It reads stdin a line at a time, parses each line whole against the schema of its pattern (the envelope only says which) before the `@MessagePattern` handler gets the request, and writes the handler's payload as the response — or the error — to stdout. `sendEvent({ event: 'log', stream, line })` writes an event.
- **`StdioClient`** (`…/stdio/stdio-client`), for a parent that makes many calls to one long-lived runtime — the extension (`RunJobProcessor` makes one call, so it reads the exec's lines itself, each parsed as `Forge.Runtime.Run.Message`): `request(Forge.Runtime.Run, { job, recipe })` sends the payload with the call's pattern and returns the parsed response; `log` events go to a callback. If the runtime exits, everything still waiting fails with its exit code; a line that breaks the protocol kills the runtime and fails what's waiting with the reason, never the caller's own process.

```ts
const app = await NestFactory.createMicroservice(RuntimeModule, {
    strategy: new StdioServer('code-workspace', [Forge.Runtime.Run.Request]),
    logger:   ['error'],                                  // Nest logs below error to stdout
});

@Controller()
export class RuntimeController {
    @MessagePattern('run') run(@Payload() request: Forge.Runtime.Run.Request) { … }   // built: returns Stdio.Payload<Run.Response>
    // later: describe (the transforms), preview, cancel
}
```

One JSON message per line, each with its `type`:

```mermaid
sequenceDiagram
    participant D as RunJobProcessor (parent)
    participant R as Runtime (child)
    R-->>D: stdout {"type":"event","event":"ready","runtime":"code-workspace","protocol":1}
    D->>R: stdin {"type":"request","id":1,"pattern":"run","job":{ … },"recipe":{ … }}
    R-->>D: stdout {"type":"event","event":"log","stream":"stdout","line":"…"}
    R-->>D: stdout {"type":"response","id":1,"status":"succeeded","failure":null}
    Note over D,R: a handler that throws answers {"type":"error","id":1,"message":"…"}
```

**`ready` comes first.** The runtime says which runtime it is and which protocol it speaks; it's the "booted" signal: the caller sends nothing before it. The extension's `StdioClient` refuses another runtime or protocol (`waitUntilReady`); `RunJobProcessor` doesn't check, since the image is picked by the recipe's type and pinned to the server's release (`FORGE_RUNTIME_TAG`): a runtime on another protocol fails the job when its lines don't parse, or when it exits without answering.

stdout is only for protocol messages. The runtime's own logs go to stderr (`System.log.useStderr()`), and so does Nest's, at error level only. A closed stdin means stop: the runtime exits, even mid-request.

### Who starts it, and for what

| Caller | Starts it with | Sends | Lifetime |
|---|---|---|---|
| `RunJobProcessor` | an exec into the job's pod (`tini -s -- node /opt/quarry/runtime/runtime.js`), streamed | one `run` | the job's: one job per pod |
| IDE (the extension) | spawn, inside the session's pod | `describe`, `preview` (many), `cancel` | the IDE's; restarted after a crash or a changed environment |

`describe` replaces `preview.py --list` and `manifest.py`; `preview` replaces `preview.py <name>`; `run` is new.

### Lifetimes: a job pod

The pod's main process only keeps it alive (`sleep` for the job's lifetime, 24 hours at most); the runtime is exec'd into it, and the pod is deleted when the runtime is done.

```mermaid
sequenceDiagram
    participant D as RunJobProcessor
    participant C as Job pod + runtime
    participant S as Forge
    D->>C: Kubes job, then exec the runtime
    Note over C: the exec starts the runtime
    C-->>D: ready
    D->>C: run { job, recipe }
    Note over D: renews the lease every 10 s while it waits
    C-->>D: log events
    C-->>D: response { status }
    D->>C: closes stdin
    Note over C: runtime exits,<br/>the pod is deleted
    D->>S: finishJob
```

- **Normally nothing is killed.** The runtime answers `run`, the processor closes its stdin, it exits, and the processor deletes the pod.
- **Killed only when something's wrong:** a cancel (the heartbeat says the job isn't running: the pod is deleted), or the job's lifetime running out (Kubernetes ends the pod).
- **If the server restarts mid-job,** the exec is gone and nobody is listening. The runtime treats a closed stdin as stop; the silent-jobs sweep retries or fails a job with no heartbeat. The pod itself stays until its lifetime runs out: nothing deletes a job's pod after a restart yet.

`RunJobProcessor` renews the job's lease every 10 s while the runtime runs — on a timer, not on events, since a transform can compute for minutes without printing — logs its `log` events (with the job's RID), and turns the response into `finish`. Anything failing on the way (no image, no room, a line that doesn't parse, an exec that ends without an answer) fails the job with that reason: one catch, in `handle`.

### Inside the code-workspace runtime

The runtime coordinates; Python only runs transforms. Each `preview` or `run` spawns a **child process**, so a crash or out-of-memory doesn't take the runtime down, and edited code is imported fresh.

```mermaid
flowchart TB
    run["run { job, recipe, token }"] --> clone["clone the workspace at recipe.runtime.commit<br/>(runtime, root, with the token)"]
    clone --> sync["uv venv + uv sync --frozen<br/>(as transform: venv in its home, cache in /cache)"]
    sync --> inputs["GET signed-input-urls (token)<br/>presigned URLs"]
    inputs --> jobjson["write job.json<br/>inputs: URLs, outputs: scratch dirs"]
    jobjson --> spawn
    subgraph spawn["spawn as transform: python -m quarry.transforms.run"]
        direction TB
        load["import the pipeline, find the transform"] --> transform["transform reads URLs,<br/>writes /scratch/out/output/part-N.parquet"]
    end
    spawn -- "file-ready, per file" --> upload["upload + register each file (token)"]
    spawn -- "exit 0 or 1" --> done["response { status }"]
```

Everything that needs the token — cloning, signed input and output URLs — is the runtime's, as root. Everything that runs the workspace's code or its dependencies — `uv sync` (a package's build can run code), the transform — is a child spawned as `transform`.

**No file changes hands.** The runtime keeps only the capabilities to switch users, so it can't `chown`. It doesn't need to: git writes the checkout readable by everyone, and `transform` only reads it; the venv lives in `transform`'s home (`UV_PROJECT_ENVIRONMENT`), so nothing is written into the checkout; and `/cache` is `transform`'s in the image, which a new cache volume copies, ownership included.

**The token reaches git only.** The clone gets it through `GIT_CONFIG_COUNT` / `GIT_CONFIG_KEY_0` / `GIT_CONFIG_VALUE_0` in its own environment (`http.extraHeader: Authorization: Bearer …`) — not in its arguments, where `ps` shows them, and not in a config file in the checkout.

**The recipe's RIDs are trusted** (decided 2026-10-29). A job doesn't re-check that the transform's refs still point at the recipe's datasets: the check resolved them when it published, and the job reads and writes the RIDs it was given. A ref renamed since then takes effect at the next push.

### Environment

The code-workspace runtime installs the workspace's `uv.lock` when the job starts (`uv sync --frozen`), with its uv cache in `/cache` (`UV_CACHE_DIR=/cache/uv`) — the code-workspace runtime's cache **volume** (`quarry-cache-forge-code-workspace`, a Kubernetes volume made by the first job to mount it), outside any pod, that survives the pods that mount it. Every code-workspace job mounts the same one. It isn't the checks' cache: their IDE image's user owns `uv/` in theirs.

```mermaid
flowchart LR
    subgraph machine["The cluster"]
        cache[("volume quarry-cache-forge-code-workspace<br/>persists: polars, duckdb, …<br/>downloaded once")]
        job1["job 1 pod<br/>created → ran → deleted<br/>uv sync ~10 s, fills the cache"]
        job2["job 2 pod<br/>created → ran → deleted<br/>uv sync 0.1 s"]
        job3["job 3 pod<br/>…<br/>uv sync 0.1 s"]
    end
    job1 -- "writes" --> cache
    cache -- "reads" --> job2
    cache -- "reads" --> job3
```

Measured 2026-10-29 in the IDE image (`quarry/code-workspace-ide:dev`) with the template's dependencies: about 10–11 s with an empty cache, 0.1 s warm (also on a volume); a bare container starts and stops in 0.2 s. The packages installed in the image don't help `uv sync` — it installs the locked versions into the venv anyway.

**Known risk, accepted for now:** the cache is writable by every job's code, so a malicious transform could tamper with cached packages that another workspace's job then installs and runs. Fixes when it matters: a cache volume per workspace, or a shared cache filled by a trusted step and mounted read-only in jobs.

## 4. Delegates: who holds which token

A runtime **carries** permissions; it can't **enforce** them. It runs in the same container as the user's code, so anything it holds, that code could read. Only the server enforces.

| Where | Token | Narrowed to |
|---|---|---|
| Build job | the **job token**, minted at `claim` by the main server (`IdentityClient.mintUserToken`, `via: 'forge-job'` — Forge is its own service since phase 3 of the split) | the **build's starter** — a full user token for now, like a check run's; narrowing it to the job's inputs and outputs needs a scope claim the verifier enforces (later) |
| Preview (IDE) | the session's token | the user |
| Check run | the run's token | the pusher |

In a job, **Python never gets the token**. The runtime holds it and gives Python only presigned URLs for its own pinned inputs and a local folder to write to. **Python runs as its own OS user** (decided 2026-10-29, built in phase 1). A process can read everything of another process of the same user — its environment (`/proc/<pid>/environ`), its memory, its files — so with one user, a transform could read the token straight out of the runtime. Every Python child is spawned as `transform` (uid 1001, `uid`/`gid` on `spawn`).

Switching users takes the right to switch, so the runtime runs as **root inside the container, with every capability dropped except switching users**: Kubes starts every pod with its capabilities dropped but `SETUID` and `SETGID`, and `allowPrivilegeEscalation: false`. Switching from root to `transform` drops even those, so the child has no capabilities at all, can't switch back, and can't read the runtime's process. The child gets only what it's handed:

- **A clean environment.** The child is spawned with an explicit `env` (`PATH`, `HOME`, `UV_CACHE_DIR`, the job's settings), never the runtime's own — nothing the runtime knows leaks through variables.
- **No access to the runtime's files.** The runtime's working files and `job.json` drafts are readable by `runtime` only; the child gets its own job file and scratch directory, owned by `transform`.
- **No capabilities.** `transform` isn't root and holds none, so it can't switch users or read other processes.

## 5. Reading inputs

Nothing is mounted or copied into the container up front. The runtime asks the server for **signed input URLs** — presigned URLs, short-lived, for exactly the pinned files, like a visitor's pass that opens certain doors for a day — and the engines read Parquet straight from storage over HTTP. Writing works the same way with **upload passes** (§7).

### What a Parquet file looks like

```mermaid
flowchart TB
    subgraph file["orders-part-0001.parquet (say 1 GB)"]
        direction TB
        subgraph rg0["row group 0 (~1M rows)"]
            direction LR
            c1["column chunk: order_id<br/>pages, compressed"]
            c2["column chunk: date<br/>pages, compressed"]
            c3["column chunk: amount<br/>pages, compressed"]
        end
        subgraph rg1["row group 1"]
            more["…"]
        end
        footer["<b>footer</b><br/>schema + for every row group and column:<br/>byte offset, size, min/max, null count"]
        rg0 ~~~ rg1 ~~~ footer
    end
```

The footer is a table of contents. A reader fetches it first (one range request at the end of the file), then only the byte ranges it needs. Presigned URLs serve byte ranges like any object storage.

### From the job to a Polars frame

```mermaid
sequenceDiagram
    participant R as Runtime (Nest)
    participant S as Server
    participant P as Python
    participant O as Storage

    Note over R: run { job, token } arrives
    R->>S: GET jobs/:rid/signed-input-urls (token)
    Note over S: token ok, the pinned files of each input,<br/>signed as presigned GET URLs (no data moved)
    S-->>R: { clean: { sequence, schema, urls } }
    R->>R: write job.json (URLs, output dirs)
    R->>P: spawn python (no token in its env)
    Note over P: TransformInput("clean", urls)<br/>.polars(lazy=True) = pl.scan_parquet(urls)<br/>nothing read yet
    Note over P: the transform builds a query,<br/>then collect or sink_parquet runs it
    P->>O: GET footer (range request)
    O-->>P: last ~64 KB: schema, offsets, min/max
    P->>O: GET date + amount chunks of the needed row groups
    O-->>P: only those bytes
```

- `TransformInput` holds URLs instead of a local directory. Polars `pl.scan_parquet(urls)` and DuckDB `read_parquet([...])` read `https://` natively, with range requests in parallel; pyarrow and pandas go through `fsspec`'s HTTP filesystem.
- **Columns:** a transform using 5 of 50 columns fetches only those 5 (Parquet is columnar).
- **Row groups:** a filter like `date >= '2026-10-01'` skips whole row groups by their min/max.
- So "20 GB of data" is often a few GB actually read — when the transform reads lazily. Eager `.polars()`, `.arrow()` and `.to_pandas()` read everything.
- The URLs are signed for the job's longest allowed run, and only for those files.

### A chain of jobs

```mermaid
flowchart LR
    raw[("raw<br/>20 GB")] --> A["job A: clean"] --> clean[("clean<br/>18 GB")] --> B["job B: join"] --> joined[("joined")] --> C["job C: aggregate"] --> summary[("summary<br/>5 MB")]
```

Every job reads its own inputs from storage — the previous job's output, not the original. Nothing is shared between containers; storage is. This is the industry's model too (storage apart from compute: Databricks, Snowflake, Foundry). What avoids re-reading big data later is **incremental transforms** (process only what's new since the last build; transactions already know what was appended), not copying data around.

## 6. Streaming: 20 GB in a 4 GB container

A lazy query is a plan, not data:

```python
orders = clean.polars(lazy=True)                              # plan: scan
result = (orders.filter(pl.col("date") >= "2026-10-01")       # plan: filter
                .group_by("customer").agg(pl.col("amount").sum()))
out.write_table(result)                                       # → runs, streaming
```

Run by the streaming engine (`collect(engine="streaming")`, or `sink_parquet`, which always streams):

```mermaid
flowchart LR
    batches["row group batches<br/>batch 1, batch 2, …"] --> filter["filter"] --> agg["partial sums per customer<br/>(hash table)"] --> finish["end of input"] --> write["write"]
    note["each batch: read, filter, add to the hash table, drop it<br/>memory ≈ a few batches + the hash table, not 20 GB"]
    agg -.- note
```

| Work | Streams? | Typical bottleneck |
|---|---|---|
| filter, select, `with_columns` | yes | I/O: reading from storage |
| group-by aggregations | yes — memory is the number of groups | CPU, then memory |
| joins with one small side | yes | CPU |
| sorts, joins of two big tables | spill to disk (DuckDB; Polars increasingly) | memory, then disk |
| eager `collect()`, `.to_pandas()`, Python row loops | no — everything in memory | memory (out-of-memory), CPU (loops are 10–100× slower) |
| decoding Parquet | — | CPU, about 1–2 GB/s per core |

Rough speeds: object storage does about 100 MB/s per connection, 1–10 GB/s with the parallel reads engines make; on the same machine or LAN as SeaweedFS, faster. Reading 20 GB is seconds to a minute; what decides 30 seconds against 30 minutes (or out of memory) is how the transform is written and `recipe.compute.memoryGb`. The template and docs should show lazy as the normal way.

## 7. Writing outputs

Outputs are written as **several files**, and each one is uploaded as soon as Python closes it, while Python writes the next. So the upload overlaps the transform: when Python exits, only the last file is left to upload, and the scratch disk holds a few files, not the whole output.

```mermaid
sequenceDiagram
    participant P as Python (writer)
    participant R as Runtime (uploader)
    participant S as Server
    participant O as Storage
    participant A as RunJobProcessor

    P->>P: write part-0 (rolls at ~256 MB)
    P-->>R: file-ready part-0
    par upload part-0
        R->>S: POST jobs/:rid/outputs/:ds/signed-url (token)
        S-->>R: presigned PUT
        R->>O: PUT part-0
        R->>S: POST jobs/:rid/outputs/:ds/files { key, size, schema }
    and keep writing
        P->>P: write part-1
    end
    P-->>R: file-ready part-1
    par upload part-1
        R->>O: PUT part-1 (same three calls)
    and keep writing
        P->>P: write part-2
    end
    P-->>R: exit 0 (part-2 was the last)
    R->>O: PUT part-2 (same three calls)
    R-->>A: done { succeeded }
    A->>S: POST jobs/:rid/finish
    Note over S: commitBatch: the outputs become new versions
```

- **Rolling files.** `write_table` pulls the result in batches (a Polars LazyFrame's batches, DuckDB's `fetch_record_batch`, or Arrow directly) and writes them with pyarrow's `ParquetWriter`, starting a new file every ~256 MB. It still streams: the whole output is never in memory. A DataFrame or Arrow table that's already in memory is split the same way.
- **A file is announced only when it's complete.** Python writes `part-N.parquet.tmp`, closes it, renames it to `part-N.parquet`, then writes `{"type":"event","event":"file-ready","path":…}` to the runtime on **file descriptor 3** — a pipe of its own, because Python's stdout and stderr carry the transform's own prints (relayed as `log` events). The same line protocol as ForgeAgent ↔ runtime, one level down. A Parquet file is only valid once its footer is written, so a half-written file is never uploaded.
- **The runtime uploads, not Python** — uploading needs the token, and retries are the runtime's problem, not the user's. It uploads a few files in parallel, and registers each on the open transaction once it's stored.
- **Backpressure.** If uploads fall behind, Python waits once N finished files are still waiting to upload. The scratch disk only ever needs a few files' worth of room.
- **The schema** is read from the Parquet files and mapped to Catalog's column types (`preview.py`'s `column_type` already does this).
- Nothing is visible until `finish` commits. A crash leaves the uploaded files on an open transaction; the abort cleans them up.
- **Not chosen: streaming bytes straight into storage** (the Parquet writer feeding an S3 multipart upload, no files on disk). Parquet allows it — it's written front to back, footer last — but every part needs its own presigned URL from the runtime, retrying a failed part mid-stream is fiddly, and it only saves the scratch disk. Rolling files get almost all of the time back with per-file retries.

## 8. What has to be built

_The phases as they were built, in October 2026: the ForgeAgent in them is `RunJobProcessor` in the server since 2026-12-02, and its `docker run` a Kubes job._

In phases, each small enough to read and review on its own (decided 2026-10-29):

| Phase | What | Proves |
|---|---|---|
| **1. Plumbing** | the `Forge.Runtime` contract and the stdio transport; the code-workspace runtime and its compute image; the ForgeAgent starting it (`runtimeImages`, limits, `/cache`), `run` over stdin, events → heartbeats, `done` → `finish`, kill on stop. `run` spawns Python as `transform`, which only imports `quarry.transforms` and exits. No token, no code, no data | a job reaches a runtime in its own container and comes back |
| **2. The code** — built 2026-10-29 | the job token at `claim`; the runtime clones the commit, `uv sync --frozen` with `/cache`, imports the pipeline and finds the transform | the right code runs in the right environment |
| **3. Reading** | presigning; signed input URLs; `TransformInput` from URLs; lazy reads | a transform reads its pinned inputs |
| **4. Writing** | signed output URLs; rolling files and `file-ready`; registering files; `commitBatch` on `finish` | a build writes new versions |
| **5. Callers** — the IDE, built 2026-10-30 | the extension's preview and the check worker's manifest go through the runtime | one path for preview, checks and builds |

The items below say what each part needs; the table says when.

**Phase 1, as built:** `Stdio` in `libraries/shared/domain/Stdio/Stdio.ts` and `Forge.Runtime` in `libraries/shared/domain/Forge/Runtime.ts`; `StdioServer` and `StdioClient` in `libraries/shared/server/stdio/`; the runtime in `applications/code-workspace/runtime/` (`main.ts`, `runtime.module.ts`, `runtime.controller.ts`; `npm run build` bundles it into `dist/runtime.js`); its image in `docker/code-workspace-runtime/` (`npm run build:code-workspace-runtime` → `quarry/code-workspace-runtime:dev`); the ForgeAgent's `JobContainers` (`docker run` and `docker kill`) and `RunJobProcessor` in `applications/forge/agent/src/`. Verified end to end by `test/e2e/forge-agent.e2e.test.ts` (a real ForgeAgent, real containers). `finish` still aborts the outputs: nothing is written until phase 4.

**Phase 2, as built:** `claim` returns `token`, minted by `JobService.claimJob` for the build's `createdBy`; the agent passes it in `run`, and starts job containers with `QUARRY_SERVER_URL` (`FORGE_AGENT_JOB_SERVER_URL`, default `http://host.docker.internal:4000`) and `--add-host host.docker.internal:host-gateway`. The runtime's `run` is a list of steps, each a child process whose lines are relayed as `log` events: clone and check out (root, the token in git's environment), `uv venv --system-site-packages` and `uv sync --frozen --no-dev` (as `transform`), then `python -m quarry.transforms.run <transform>` (`applications/code-workspace/transforms-python/src/quarry/transforms/run.py`: imports the pipeline at the commit and finds the transform). A failed step fails the job as `<step> failed with exit code N`. The image adds git and CA certificates. Tests: the e2e test builds from a real workspace commit (and fails a transform the commit doesn't have); `test/forge/agent-api` checks the token acts as the build's starter; `tests/test_run.py` covers `run.py`.

**Server**

1. Presigning in `FileStorage` (`infra/file-storage.ts`): GET, PUT and multipart PUT URLs (SeaweedFS's S3 API supports them).
2. The job token, minted at `claim`: scoped to the job's attempt, its pinned inputs (read) and outputs (write). **Phase 2**, decided 2026-10-29 — phase 1 runs without one.
3. Pinning inputs at `claim` (`job.inputs`).
4. `GET jobs/:rid/signed-input-urls` → presigned URLs; `POST jobs/:rid/outputs/:ds/signed-url` → upload URLs; `POST jobs/:rid/outputs/:ds/files` → registers files on the open transaction. All gated by the job token.
5. `TransactionService.commitBatch`, and `finish` committing on success instead of aborting.

**Shared**

6. `Stdio` and `Forge.Runtime`: the message contract — built with `Forge.Runtime.Run` and the events `Stdio.Event.Ready` and `Stdio.Event.Log`; `describe`, `preview` and `cancel` come with their callers.
7. The stdio transport: `StdioServer` (custom transport strategy) and `StdioClient`.

**Code-workspace runtime**

8. The Nest runtime (`describe`, `preview`, `run`, `cancel`), spawning Python per operation, and uploading output files as Python announces them.
9. `quarry.transforms`: `TransformInput` from URLs; `write_table` writing rolling files and announcing each (`file-ready`); a `run` entry point reading `job.json`; `describe` and `preview` behind the runtime.
10. **A separate compute image**, `quarry/code-workspace-runtime` — not the IDE's, which is `quarry/code-workspace-ide` (decided 2026-10-29): compute scales on its own and needs no editor. The runtime, Node, Python, uv, git; `/cache` from the agent.

**ForgeAgent**

11. The ForgeAgent's runtime protocol, the same for every runtime: `runtimeImages`, `docker run -i` with limits and the type's `/cache` volume, the stdio client, heartbeats from events, kill on stop, `done` → `finish`.

**Callers moving to the runtime**

12. The extension's preview and the check worker's manifest go through the runtime instead of `preview.py` and `manifest.py`.

### Phase 3: reading the inputs — built 2026-10-30

**Goal:** a transform reads its pinned inputs from storage, by parameter name, with only signed URLs in Python. Nothing is written yet.

```mermaid
sequenceDiagram
    participant A as ForgeAgent
    participant S as Server
    participant R as Runtime (root)
    participant P as Python (transform)
    participant O as Storage

    A->>S: POST jobs/:rid/claim
    Note over S: pins each input: its latest committed transaction on main → job.inputs
    S-->>A: job (with inputs), recipe, token
    A->>R: run { job, recipe, token }
    Note over R: clone, uv sync (phase 2)
    R->>S: GET /api/forge/jobs/:rid/signed-input-urls (token)
    Note over S: job running and read on each input, then each pinned version's files, presigned for the job host
    S-->>R: { datasetRid: { sequence, schema, files: [{ url, bytes }] } }
    R->>P: job.json: inputs by parameter (recipe.runtime.inputs) → their URLs
    P->>O: range GETs, only the needed columns and row groups
    P-->>R: exit 0
```

**1. The parameter mapping, in the recipe.** `Forge.Recipe.Runtime`'s `code-workspace` member gains `inputs: Record<parameter, Dataset.Rid>` and `outputs: Record<parameter, Dataset.Rid>`. `CheckPublisher` already resolves each ref by its parameter name; it keeps the names instead of dropping them. `inputDatasetRids` / `outputDatasetRids` stay the sets Forge plans and gates with. The runtime looks nothing up by path (the RIDs are trusted).

**2. Pinning, at `claim`.** In the claim's transaction, each input's latest committed transaction on the build's branch (main) goes into `job.inputs` (`Record<Dataset.Rid, Transaction.Rid>`, which exists and is unfilled). Build creation already refuses an input with no data. *Until phase 4*, an input built earlier in the same build pins its old version, since outputs aren't committed yet.

**3. Presigning, in Catalog.** `FileStorage` gains `presignGet(key)` (`@aws-sdk/s3-request-presigner`, new dependency). The URL's host is part of its signature, and `S3_ENDPOINT` (`localhost:9000`) means nothing inside a container, so presigning uses its own endpoint: **`STORAGE_ENDPOINT`** — storage as job containers reach it (`http://host.docker.internal:9000` locally, the real store's address in production). `CatalogStorageService.getSignedReadUrls(principal, datasetRid, transactionRid)`: `@SecurityGate('read')`, `@Audit('read', { op: 'read-passes' })`, resolves that version's files (`resolveView` at the transaction's sequence) and presigns each. URLs live for the job's longest run (`QUARRY_READ_PASS_TTL`, default 12 h, as the token).

**4. Signed input URLs, in Forge.** `GET /api/forge/jobs/:rid/signed-input-urls`, called by the runtime with the job token: the job must be running; for each of `job.inputs`, Catalog's `getSignedReadUrls` call (`SignedUrl.Read`). Response by dataset RID: `{ sequence, schema, files: [{ url, bytes }] }`. One call per job.

**5. The runtime.** After `uv sync`: one request for the signed input URLs, then `job.json` in `transform`'s home — `{ "transform": name, "inputs": { parameter: { "rid", "sequence", "files": [url, …] } } }` — and `python -m quarry.transforms.run job.json`.

**6. `quarry.transforms`.** `TransformInput(rid, sequence, files, schema)` — a list of files, URLs or local paths alike (preview passes its downloaded sample as a one-item list), and the dataset's schema. `polars(lazy)` is `pl.scan_parquet(files)`, or for a CSV dataset `pl.scan_csv(files, separator, quote_char, has_header, schema)` with the schema's reader and column types (still lazy) — a version's files are all one format, enforced on upload; `arrow()` and `pandas()` go through Polars (no new Python dependencies); the DuckDB context reads `read_parquet([files])` or `read_csv([files], delim, quote, escape, header, columns)`, as the server's `scan` does. `path()` (a local directory) is replaced by `files()`. `run.py` reads `job.json`, builds the inputs by parameter, and calls the transform; its outputs get a `TransformOutput` that does nothing yet (phase 4 writes them).

**CSV inputs (decided 2026-10-30).** Read through the dataset's schema, as Foundry does. Polars can't read three things the schema allows — a delimiter longer than one character, an escape character other than the quote (Polars only knows doubled quotes), and `binary` columns — so those fail the job with the reason (`Input … is a CSV Polars can't read: …`) rather than being misread. Checked in the runtime image (Polars 2.0.0): dates, timestamps (space or `T`), `decimal(p,s)`, booleans, quoted delimiters, headerless files.

**7. Tests.** Server: `claim` pins each input's latest committed transaction; signed input URLs need the job running and read on the input; each is a working URL (fetch it, get the file's bytes). Python: `TransformInput` over several files. E2E: a real dataset (uploaded CSV, so its files exist), a transform that reads it lazily and prints its row count; the agent's log shows it.

**Checked first (spike, 2026-10-29):** two Parquet files uploaded to the local store, GET URLs presigned for `host.docker.internal:9000`, read inside the runtime image as one list — no options needed, plain `http://` and query strings included. Polars `scan_parquet(urls)` lazy with a filter and two columns across both files: the right rows; count, `read_parquet`, `.to_arrow()`, `.to_pandas()`: all rows. DuckDB `read_parquet([...])`: right count and sum; a view over the list as a SQL literal, then a filter: right rows (a view can't take the list as a prepared parameter — DDL isn't preparable — so `DuckDbContext` keeps writing it as a literal). Not measured yet: how many bytes a lazy read fetches (the pushdown), on a big file.

**Decided (2026-10-29):** `STORAGE_ENDPOINT`; presigning in Catalog, the job-level endpoint in Forge; `TransformInput.files()` replaces `path()`.

### Phase 4: writing outputs — built 2026-10-30

**Goal:** a succeeded job's outputs become new versions of their datasets, and a child job in the same build reads its parent's fresh output. Builds materialize.

```mermaid
sequenceDiagram
    participant P as Python (transform)
    participant R as Runtime (root)
    participant S as Server
    participant O as Storage
    participant A as ForgeAgent

    P->>P: write_table: rolling Parquet files in its scratch folder
    P-->>R: fd 3: file-ready (output, path)
    R->>S: POST jobs/:rid/outputs/:dataset/signed-url (token)
    S-->>R: key + presigned PUT
    R->>O: PUT the file, while Python writes the next
    R->>S: POST jobs/:rid/outputs/:dataset/files (token)
    Note over S: reads the file's footer (columns, rows), registers it on the output's open transaction
    P-->>R: exit 0, every output written
    R-->>A: response: succeeded
    A->>S: POST jobs/:rid/finish
    Note over S: one database transaction: job succeeded, outputs committed (commitBatch), ready children scheduled
```

**1. Python writes files.** `TransformOutput.write_table(data)` writes rolling Parquet files of about 256 MB to `transform`'s scratch folder (`<home>/out/<parameter>/part-N.parquet`), streaming: a LazyFrame through its batches, a DuckDB relation through `fetch_record_batch`, an Arrow table or DataFrame in slices. Each file is written as `.tmp`, closed, renamed, then announced on **file descriptor 3** — `{"type":"event","event":"file-ready","output":"<parameter>","path":"…"}` — a pipe of its own, since stdout and stderr carry the transform's prints. `run.py` replaces `drop` with this writer, and fails the job if a declared output wasn't written (as preview already refuses).

**2. The runtime uploads them.** It reads fd 3; for each file, in parallel (a few at a time): a **signed output URL** (`POST /api/forge/jobs/:rid/outputs/:dataset/signed-url { filename }` → `{ key, url }`), a `PUT` of the file to the URL, then **registering** it (`POST /api/forge/jobs/:rid/outputs/:dataset/files { filename }`). After Python exits it waits for the last uploads; any failed upload or registration fails the job. One `PUT` per file — S3 takes up to 5 GB that way, and a file is ~256 MB, so no multipart upload.

**3. The server.**

- `FileStorage.presignPut(key)` — like `presignGet`, signed for `STORAGE_ENDPOINT`.
- **Signed output URLs:** the job must be running, the dataset one of its outputs; the key is `Dataset.getStorageKey(dataset, job.outputs[dataset], filename)` — the output's own open transaction. Write on the dataset is the token's (checked again when the file is registered, by RLS).
- **Registering a file:** DuckDB reads its footer — columns and row count, as an upload's Parquet is inferred (it also proves the file is Parquet) — and the file is registered on the output's open transaction (`TransactionService.registerChanges`).
- **The output's schema** comes from its files: every file of one output must have the same columns, or the job fails; that schema is committed with the output.
- **`commitBatch`** in Catalog (beside `openBatch` / `abortBatch`): commits several open transactions together, each taking the next sequence on its branch with the schema staged on it. A repeated `finish` never reaches it — the job is no longer running.
- **`finish` commits, atomically.** On success, in **one database transaction**: the job is recorded succeeded, its outputs are committed (`commitBatch`, through the Catalog repository its module exports for sharing a transaction — AGENTS.md §10), and ready children are scheduled. Committing after scheduling would let a child be claimed, and pin its parent's *old* version, in between. On failure, outputs are still aborted.

**4. Tests.** Python: `write_table` from a LazyFrame, a DuckDB relation and an Arrow table rolls files and announces each; a declared output not written fails. Server: signed output URLs need a running job and one of its outputs; registering reads the footer and refuses a non-Parquet file or a different set of columns; `finish` commits the outputs, and a repeat doesn't commit twice; a failed job's outputs are aborted. E2E: a chain A → B in one build — A writes, B reads A's new version and prints its rows; the outputs have new versions with schemas.

**As built, where it differs from the plan above:**

- **Uploads go one at a time**, in order, while Python writes the next file (`OutputUploads`, `applications/code-workspace/runtime/src/output-uploads.ts`) — still overlapping writing and uploading, without a pool.
- **The events pipe is named by `QUARRY_EVENTS_FD`** (3 under the runtime), so tests can hand `run.py` any pipe.
- **An announced file must be a `.parquet` file directly in its output's folder** — the transform runs the workspace's code and the runtime uploads as root, so anything else (`/work/job.json`, any file root can read) fails the job instead of being uploaded.
- **`write_table` streams and takes the whole output once:** a LazyFrame (`collect_batches`) or a DuckDB relation (`to_arrow_reader`) is computed as it's written; a second `write_table` on the same output raises. An output with no rows is still one file, with its columns.
- **`commitBatch` doesn't skip committed transactions:** a repeated `finish` never reaches it (the job is no longer running), so there's nothing to skip. Since phase 3 of the split, Forge reaches it through Catalog's `commitTransactions` call, which commits before Forge's own transaction does — if Forge's commit then fails, a repeated `finish` *does* reach it, and is refused (*Unverified* in architecture-split.md, phase 3).

Tests (`applications/forge/server/` since phase 3 of the split): `test/forge/output-files` (signed output URLs need a running job and one of its outputs; registered files are committed with the job under their footers' schema; different columns are refused), `agent-api` and `build-graph` (a succeeded job's outputs committed once, a failed one's aborted), `tests/test_run.py` (files announced, rolling, an empty output, an unwritten output fails, write once), and the e2e chain: W reads an uploaded CSV and keeps 2 of 3 rows, X reads W's new version in the same build.

**Decided with the plan (2026-10-30):**

- **The schema comes from the server reading each file's footer**, not from Python reporting it: what's committed describes the bytes actually stored, whatever the transform claims.
- **No backpressure yet:** Python doesn't wait for uploads, so the scratch disk must hold a whole output in the worst case. Waiting once N files are pending comes later, if disks fill.
- **An output the transform didn't write fails the job**, rather than committing an empty version.

### Phase 5: the IDE on the runtime — built 2026-10-30

**Goal:** the IDE's Preview and its transform list go through the same runtime jobs use, running **inside the IDE session container** — no container of its own. The extension stops spawning Python itself; it talks to the runtime over stdio, and the runtime spawns Python, as in a job.

```mermaid
sequenceDiagram
    participant E as Extension (IDE container)
    participant R as Runtime (IDE container, the session's user)
    participant P as Python (preview.py)
    participant S as Server

    E->>R: spawn node runtime.js (on first use, kept while the IDE is open)
    R-->>E: stdout: ready
    E->>R: describe { folder }
    R->>P: python -m quarry.transforms.preview --list
    P-->>R: the transforms
    R-->>E: response: the transforms
    E->>R: preview { folder, transform, rows, session }
    R->>P: python -m quarry.transforms.preview <transform> (the session's token in its env)
    P->>S: samples of the inputs
    P-->>R: the result JSON
    R-->>E: response: the result
    E->>R: cancel (the user clicked stop, or a new preview replaced it)
    R->>P: kill
```

**1. The contract: `CodeWorkspace.Runtime`**, extending `Stdio` like `Forge.Runtime`: `Describe` (`folder` → `CodeTransform.Listing`), `Preview` (`folder`, `transform`, `rows`, `session: { serverUrl, token }` → `CodeWorkspace.Preview.Result`), `Cancel` (kills the running preview). The runtime serves Forge's `run` and these three; each caller uses the calls that fit where it runs.

**2. The runtime** gains three handlers, each spawning `quarry.transforms.preview` from the workspace's `.venv`, as today's extension does. In the IDE the runtime runs as the session's user (`quarry`, not root): no user switch, and the token is the session's own — the user's, in the user's IDE. One preview at a time: a new one, or `cancel`, kills the running one.

**3. The IDE image** gets `runtime.js` (built before it, by `npm run build:code-workspace-ide`). The extension runs it with the Node it runs in itself (`process.execPath`, openvscode-server's Node 22).

**4. The extension** keeps one runtime: started on the first describe or preview, through `StdioClient`; started again if it exits; closed with the extension. `runPreview` and `getTransformsFromFolder` become requests; their parsing of Python's output moves into the runtime.

**5. Tests.** The runtime's handlers, driven over stdio with a real workspace folder (describe; a preview's result; cancel kills it). The extension has no tests today; it's checked by hand in a session.

**As built:** `CodeWorkspace.Runtime` in `libraries/shared/domain/CodeWorkspace/Runtime.ts`; the runtime's `PreviewController` (`applications/code-workspace/runtime/src/preview.controller.ts`), served beside the job's `RuntimeController`; the extension's `session-runtime.ts` (one runtime, `process.execPath` + `/opt/quarry/runtime/runtime.js`) and `pipeline.ts` (requests instead of spawning Python); the IDE image copies `runtime.js` (`npm run build:code-workspace-ide` bundles it first). Tests: `applications/code-workspace/runtime/test/preview.test.ts` starts the runtime from source and drives it with `StdioClient` — describe, a preview's output and logs, cancel returning null — part of `npm test`. Checked by hand in the IDE image: the openvscode Node runs it as `quarry`, against a `uv venv --system-site-packages` working copy. Sessions pick it up after **IDE → Restart** (a new container from the new image).

**Not in this phase:** the check worker's manifest (`manifest.py`, by `docker exec`) stays as it is — moving it is the same change for another caller, later.

## 9. Open questions

- **Narrowing the job token:** it's the build starter's full token for 12 h (`SessionTokens`). Narrowing it — this job's workspace, inputs and outputs — needs a scope claim and the verifier and guards enforcing it; renewing it for jobs longer than 12 h needs a way too (the heartbeat could).
- **Presigned URL lifetime** against the longest job; re-fetching URLs mid-job if they expire.
- **Preview inputs:** keep downloading samples, or sample to storage and hand URLs over, so preview and run read the same way.
