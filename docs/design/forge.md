# Forge — Builds

_Draft, 2026-10-25. **Built 2026-10-26–27**: publishing recipes; initializing, listing and canceling manual builds; delivery (since 2026-10-28 a durable queue), the ForgeAgent API and a ForgeAgent scaffold that starts and finishes jobs without compute ([§8](#8-what-runs-today)). Nothing runs a job yet — the ForgeAgent, the relay and finishing jobs are planned (marked below). **Since 2026-12-02** the server runs jobs itself: `RunJobProcessor` in Kubes jobs ([kubes.md](kubes.md)); the ForgeAgent, its API and its token are gone (§2). **Since 2026-12-04** each job is driven by its application's runner, through execs ([forge-runtimes.md](forge-runtimes.md)). Split from [transforms.md](transforms.md) §5. Related: what a build writes, [catalog.md](catalog.md); permissions, [gatekeeper.md](gatekeeper.md); queues, [jobs.md](jobs.md). Foundry background: its [Builds](https://www.palantir.com/docs/foundry/data-integration/builds/) docs._

**Forge** computes new versions of datasets. It's a platform service like Catalog, not part of Code Workspaces: **producers** (a workspace's checks, later Pipeline Builder and syncs) publish **recipes**; anything can start a **build** of them (a Build button, Data Lineage, a schedule). The name is a noun only — what it does is **build**: "built 2 hours ago", never "forged".

## 1. Model

| Thing | RID | What it is | Changes? |
|---|---|---|---|
| **Recipe** | `ri.forge.main.recipe.…` | How to compute some datasets: the runtime that runs it (and what that runtime needs, e.g. a commit and a transform), its inputs (the datasets it reads, the credentials its runtime connects with), its outputs | immutable — a new version is a new recipe |
| **Build** | `ri.forge.main.build.…` | One request to bring datasets up to date on a branch: its target, its **plan**, its status | status only |
| **Job** | `ri.forge.main.job.…` | One run of one recipe within one build: pinned input versions in, one transaction per output | status, attempt, times |

None is a library resource. Shared types: `Forge.Recipe`, `Forge.Build` (with `Forge.Build.Plan`), `Forge.Job`, `Forge.API` in `@quarry/shared/domain`; branches are `Foundations.Branch`.

- **Producers publish, builds run.** A Code Workspace publishes one recipe per transform on every commit (checks), per branch; Pipeline Builder will publish one per pipeline on deploy. Clicking Build or a schedule firing never publishes — it runs the current recipe.
- **Runners run jobs.** One per runtime type — `code-workspace`, `data-connection` and `holocron` — each a method of its application's, marked `@ForgeJobRunner`. A recipe's `runtimeConfig` names its type and holds what that runner needs (for a workspace: the commit and the transform). `RunJobProcessor` makes the job's pod and hands it to the runner; Forge itself only plans, pins, locks, leases and finishes, and knows no runner's details ([forge-runtimes.md](forge-runtimes.md)).
- **One producer per dataset per branch.** A dataset has at most one *current* recipe on a branch; many over time (history), different ones on different branches.
- **The plan** is the build's graph, as an adjacency list over recipes: `{ roots, children }`. A recipe is a child of every recipe in the build whose output it reads; roots wait for nothing. Made by `Forge.Build.Plan.create(recipes)`, which refuses a cycle (`Plan.CycleError`); fixed when the build is created.
- **What a failure does** is the build's `failureStrategy` (`Forge.Build.FailureStrategy`). `jobRetryCount` (default 0): how many more attempts a failed job gets, as `attempt + 1`, before it fails. `onJobFailure`, once it has failed: `cancel-descendants`, the default — only the jobs needing the failed job's outputs, directly or further down; independent branches run on, and the build fails once they've finished — or `cancel-build`, everything still unfinished at once.
- **One job per node** of the plan. A recipe writing several datasets is one job that writes them all together — building one of them rebuilds its siblings.
- **Targets** (`Forge.Build.Target`): `manual` — exactly the targets' recipes, no walking upstream (a Build button; the only one built); `upstream` — the targets and every out-of-date ancestor; `connecting` — only what lies between some inputs and the targets.

**Statuses.**

```
build   running ──▶ succeeded | failed | canceled

job     waiting ──▶ queued ──▶ running ──▶ succeeded | failed
           │           ▲            │
           │           └── retry ───┘            (a failed attempt with retries left: attempt + 1)
           └───────────┴────────────┴──▶ canceled

        waiting     parents not finished (the default)
        queued      may run now: its message is on its way to a free job slot (the outbox, then Redis)
        running     the server took it; its pod runs
        canceled    stopped before finishing: the build was canceled, or a job it needed failed (any job, with cancel-build)

        Whether a queued job's message is in Redis yet is the durable queue's business
        (docs/design/durable-queues.md), not a job status. Named `scheduled` until 2026-11-28, when "schedule"
        came to mean schedules (schedules.md).
```

## 2. Components

The **server orchestrates and runs** — it decides what runs when, and `RunJobProcessor` (Forge's `services/run-job/`, since 2026-12-02) takes each job and runs it in a **Kubes job** ([kubes.md](kubes.md)): one pod on Kubernetes, which does the compute. In between, the **job table** in Postgres and a **queue** in Redis carry "run this job".

**Delivery is a durable queue** ([durable-queues.md](durable-queues.md); moved onto it 2026-10-28). The server decides a job may run by setting it `queued`, and **in the same transaction adds its message** (`run job X, attempt N`) to the platform's outbox, `durable.outbox` — the dual write between Postgres and Redis can't split: a commit has its message, a rollback has none. After the commit the durable queue sends it to BullMQ (`forge.run-job`, job id `<rid>_<attempt>`) — the fast path, best effort. Every minute the server's **outbox sweep** (`durable.sweep.outbox`) sends again what wasn't sent, or was sent over 2 minutes ago and never acked — Redis runs without persistence, so a restart loses its messages; a message still there has the same job id and is ignored. The message is **acked** (deleted from the outbox) in the transaction that **starts** the job — `claim` moves it `queued → running` once per attempt, so a duplicate message gets a 409 — or that **cancels** it (a canceled or failed build). Postgres stays the source of truth; Redis only delivers.


```mermaid
flowchart TB
    trigger["Build button · Data Lineage · schedule"] -- "POST /api/forge/builds" --> api

    subgraph server["Server (the API) — orchestrator"]
        api["ForgeService<br/>create · advance · cancel"]
        pg[("Postgres · forge schema<br/>recipe · build (+ plan) · job")]
        api --> pg
    end

    pg -- "queued jobs' messages<br/>(durable.outbox)" --> relay["durable queue relay<br/>after each commit · durable.sweep.outbox every 60 s"]
    relay -- "run job X" --> redis[("Redis · BullMQ<br/>forge.run-job")]
    redis --> agent

    subgraph machine["The server and its cluster"]
        agent["RunJobProcessor<br/>slots · claim · heartbeat · logs · finish"]
        agent -- "Kubes job" --> c1["job pod"]
        agent --> c2["job pod"]
    end

    agent -- "claim · heartbeat · finish, in process" --> api
    c1 -- "code (Git) · inputs · output files<br/>scoped token" --> api
    api -- "transactions" --> catalog[("Catalog<br/>datasets, object storage")]
```

| Component | Does | How many |
|---|---|---|
| **Server** — `ForgeService`, `JobService` | `ForgeService`: creates builds (collect the plan, validate, open the outputs' transactions, persist), lists and cancels them, and finishes jobs — which advances the build (commit the job's outputs, schedule the children now ready; on a failure, schedule another attempt while its failure strategy allows, else cancel what it says). `JobService`: a job's claim and heartbeats (`RunJobProcessor`) and what its runtime asks for while it runs (signed URLs, registering files). and the silent-jobs sweep: running jobs with no heartbeat for 2 minutes, finished as failed | the Forge service |
| **Delivery** — the durable queue `Forge.DurableQueue.RunJob` | A queued job's message is added to `durable.outbox` with the change that queues it, relayed to BullMQ (job id `<rid>_<attempt>`) after the commit and by the platform's every-minute sweep, and acked when the job starts or its build ends — [durable-queues.md](durable-queues.md) | — |
| **Queue** — BullMQ on Redis | Delivers "run job X" to the server's `RunJobProcessor`: one queue, `forge.run-job` | — |
| **`RunJobProcessor`** | Takes a job when it has a free slot (`FORGE_JOB_SLOTS`), calls `claimJob`, creates a Kubes job from its type's spec with the recipe's compute (and what its `@ForgeJobSpec` adds), hands it to the type's `@ForgeJobRunner`, heartbeats, calls `finishJob`; deletes the pod on cancel. Never moves data | in the server |
| **The runner** | Its application's: execs into the pod — for `code-workspace`: clones the commit, installs its lock, streams the transform with its handoff, answers its write-URL requests, registers and commits its outputs (Catalog's `DatasetsOutputMiddleware`) | in the server |
| **Job pod** | Python, as `transform`: reads the inputs through signed URLs, runs the function, `PUT`s the output files, exits 0 or 1 | one per job, removed after |
| **Catalog** | Datasets, their transactions and files — what jobs read and write | — |

**Why the server runs jobs itself (since 2026-12-02).** Until then a ForgeAgent per machine pulled jobs and ran them with `docker run`, talking to Forge over its own API (`/api/forge-agent/…`, a token of its own). Kubernetes is that layer now: the cluster places pods and runs them on whichever node has room, so the agent had nothing left to do. `RunJobProcessor` claims, heartbeats and finishes through `ForgeService` in the server's process (`claimJob` and `finishJob` return null when the attempt isn't the one to claim or finish; `heartbeatJob` returns whether it's still running), and since 2026-12-04 the job's work is driven from the server too, by its application's runner (§5). The agent's API, token and process are deleted.

## 3. Schema

Migration: `platform/server/migrations/forge/001_initial.sql`. Datasets and producers are other services' resources, so their columns reference `library.resource` (database.md rule 3); transactions are Catalog's and have no FK. A job's transactions are kept keyed by dataset: Forge can't join `catalog` (rule 2), and aborting a transaction goes through its dataset.

```sql
-- ── recipes ──────────────────────────────────────────────── built ──

forge.recipe                       -- immutable: one row per publish
  rid             recipe_rid  PRIMARY KEY
  producer_rid    → library.resource    -- the workspace, the source, Holocron's object type
  branch          text
  runtime_config  jsonb                 -- Forge.Runtime.Config: which runtime runs it, and what that runtime needs
  compute         jsonb                 -- { cpuCores, memoryGb }
  published_by    → identity.user, NULL = the system
  published_at    timestamptz
  INDEX (producer_rid, branch)

forge.recipe_input                 -- what it needs, and the action it needs on it
  recipe_rid         → forge.recipe
  resource_rid       → library.resource   RESTRICT
  kind               'dataset' | 'credential'
  gatekeeper_action  gatekeeper.action    -- a dataset: read; a credential: read or write
  PRIMARY KEY (recipe_rid, resource_rid)
  INDEX (resource_rid)                  -- what needs this resource

forge.recipe_output                -- what it writes
  recipe_rid    → forge.recipe
  resource_rid  → library.resource      RESTRICT
  output        jsonb                   -- Forge.Recipe.Output: a dataset (and its transaction type), or an object type's index
  PRIMARY KEY (recipe_rid, resource_rid)

forge.current_recipe               -- the pointer; replaced on every publish
  resource_rid  → library.resource
  branch        text
  recipe_rid    → forge.recipe
  PRIMARY KEY (resource_rid, branch)    -- one producer per resource per branch

-- ── builds and jobs ─────────────────── built, except columns marked (P) ──

forge.build
  rid               build_rid  PRIMARY KEY
  branch            text
  fallback_branches text[]
  target            jsonb               -- Forge.Build.Target
  plan              jsonb               -- Forge.Build.Plan: { roots, children }, written once
  force_build       boolean
  failure_strategy  jsonb               -- Forge.Build.FailureStrategy: { onJobFailure, jobRetryCount }
  status            text                -- running | succeeded | failed | canceled
  created_by        → identity.user, NULL = the system
  schedule_rid      → forge.schedule, NULL = started by hand (schedules.md)
  created_at        timestamptz
  finished_at       timestamptz         -- NULL while running
  INDEX GIN (target -> 'datasetRids')   -- builds of this dataset
  INDEX (created_at DESC)

forge.job                            -- (P) = planned
  rid           job_rid  PRIMARY KEY
  build_rid     → forge.build
  recipe_rid  → forge.recipe
  status        text                    -- waiting | queued | running | succeeded | failed | canceled
  attempt       integer                 -- 1, then each retry
  failure       jsonb                   -- { message }
  inputs        jsonb                   -- { <dataset rid>: <transaction rid> }: the version of each input it read, pinned when it starts
  outputs       jsonb                   -- { <dataset rid>: <transaction rid> }: each output's transaction, opened when the build is created
  queued_at     timestamptz             -- may run from here: roots at initialization, children when their last parent finishes, a retried attempt
  started_at    timestamptz
  heartbeat_at  timestamptz             -- not indexed, so heartbeats stay HOT updates
  log_key       text                (P) -- the job's log in object storage
  finished_at   timestamptz
  UNIQUE (build_rid, recipe_rid)      -- one job per node of the plan
```

**Why the plan is a column, not an edges table.** It's written once and never updated, and every question about it — which jobs are ready, what to cancel, drawing the graph — is about one build, so it's loaded whole and handed to `Forge.Build.Plan`'s functions (§6) in the shape they use. An edges table would only pay off for edge queries across builds; lineage uses recipes, not job edges.

**Why a job's transactions are `jsonb` on the job, but a recipe's datasets are rows.** A job's inputs and outputs are only ever read with the job (to start it, cancel it, show it); the reverse questions have other answers — what wrote a version is on the transaction itself (its provenance names the job), and staleness goes from a dataset's latest transaction to its job. Keyed by dataset, each says which version of *this* dataset. A recipe's datasets are different: they're queried across recipes, starting from a dataset — "what reads this dataset?" (lineage downstream), "what does this recipe read?" walked recursively (upstream builds) — and each row is checked on publish (read on an input, write on an output); rows give that foreign keys, plain indexes and per-row policies. No parameter names: Forge needs sets of datasets; only the runner needs to know which is which, and the code says (§5).

**Inputs and their actions.** A recipe's inputs are `Forge.Recipe.inputs`, `{ <rid>: { kind, gatekeeperAction } }`, mirroring its outputs. A dataset is always read. A credential's action depends on who holds its values: **read** when Quarry's own runtime does (a sync: viewers use a credential without seeing it), **write** when the recipe's own code does (a transform could print it, and revealing a credential takes write, keychain.md). The publisher service sets it, never the user's code, and the table's check allows nothing else. Only datasets feed the plan, pinning, staleness, lineage and the computation (`Recipe.getDatasetInputs`); every input, whatever its kind, is checked at its action on publish and on every build, and is in the job's token scope at that action (`Recipe.getJobScope`).

**Row-level security.** A recipe is its producer's: seen with discover on the producer, published with write on it — plus each input's `gatekeeper_action` on it and write on each output; moving the pointer is write on the dataset. A build is seen by whoever can discover one of its targets, and created or canceled by whoever can write all of them; its jobs follow the build.

## 4. A build, end to end

### Creating it — built

`POST /api/forge/builds` → `ForgeService.initializeBuild` (the build and its jobs), in phases:

1. **Collect the plan.** Each target is read through Catalog first (`get`): one the caller can't see is a 404 — RLS would hide its recipe, and it would read as nothing building it. Then `RecipeService.getCurrentForEach`: each target's current recipe — on the build's branch, then its fallbacks — by RID; a target nothing produces is a 409. A recipe writing several targets is one node. `Forge.Build.Plan.create(recipes)` links a recipe to every recipe in the build reading its outputs (`children`); recipes with no parent are the `roots`. A recipe never reached from the roots is on a cycle or waits on one: `Plan.CycleError`, a 409. Manual only, main only for now (400 otherwise).
2. **Validate** (`assertPermissionsOnPlan`). Write on every output (siblings too), every input at its `gatekeeperAction` — one `gatekeeper.assertAll` per action; an input not built in this build must already have data (Catalog's `assertNotEmpty`: a dataset at sequence 0 is a 409).
3. **Open the outputs' transactions** (`openTransactionsForOutputs`). One planned job per recipe (`PlannedJob`: its RID, recipe and outputs) and a `Catalog.Transaction.Opening` per output — a snapshot, provenance `{ buildRid, jobRid }` — keyed by dataset. Catalog's `openTransactions` opens them all in one Catalog transaction, or none: a dataset already being written is a 409. No other writer gets in until the build finishes.
4. **Persist** (`ForgeRepository.initializeBuild`). The build (with its plan), one job per node with its output transactions — the roots `queued`, their messages added to the outbox, the rest `waiting` — in one database transaction; it returns the jobs by RID. If this fails, the transactions from 3 are aborted.
5. **After the commit**, the durable queue automatically relays the roots' messages to Redis. `ForgeService` announces each job.

### Running it — built, with retries and the silent-jobs sweep

```mermaid
sequenceDiagram
    autonumber
    participant S as Server
    participant PG as Postgres
    participant R as Durable queue (outbox + relay)
    participant Q as Redis (BullMQ)
    participant A as RunJobProcessor
    participant C as Job pod

    S->>PG: build + jobs · roots queued · their messages in the outbox (one transaction)
    S->>R: relay (after the commit)
    R->>Q: run job A (id A_1)
    R->>PG: outbox: A_1 sent
    Q->>A: job A (when a slot is free)
    A->>S: claimJob A
    S->>PG: pin inputs · A running · A_1 acked (one transaction)
    S-->>A: the job (pinned inputs, output transactions) · its recipe · the job's token
    A->>C: Kubes job (image, cpu, memory), handed to the type's runner: execs, then the transform streamed
    loop every 10 s
        A->>S: heartbeatJob A
        S-->>A: still running (or not, if canceled)
    end
    C->>S: fetch code (the clone) · asks a signed URL per output file
    S-->>C: write URLs · files registered as they're uploaded
    C-->>A: exit 0: the runner commits the outputs
    A->>S: finishJob A succeeded
    S->>PG: A succeeded · its outputs committed (Catalog) · ready children queued · their messages added
    S->>R: relay (after the commit)
    Note over R,Q: B and C are delivered, and so on until every job is done
```

**Claiming** (`ForgeService.claimJob`): first each input is pinned to its dataset's newest committed version (Catalog's `get`, its `lastSequence`) — for an input built in this build, the version its parent just committed. Then `ForgeRepository.claimJob` records the pins in the job's `inputs` and moves it to `running` — accepted once per attempt, from `queued` (`UPDATE … SET status = 'running' WHERE rid = … AND attempt = … AND status = 'queued'`) — and withdraws its message in the same transaction: `running` is what decides ownership, so a duplicate message gets `null`. The reply is the job, its recipe and the job's token: a user token for the build's starter (`via: 'forge-job'`), minted by the main server (`IdentityClient.mintUserToken`).

**Finishing** (`ForgeService.finishJob`). `ForgeRepository.finishJob`, in one database transaction — Forge's; the outputs' commit is a call to Catalog inside it (§8): the build is locked (`lockForJob`), then the job records its outcome — `null` unless this attempt is the one running (another attempt's, or its build canceled meanwhile).

- **succeeded** — all the job's output transactions are committed together (Catalog's `commitTransactions`: a job's outputs update together or not at all), then `queueReadyChildren`: `Forge.Build.Plan.getReadyChildren(plan, job, succeeded)` → each child whose parents have all succeeded goes `waiting → queued` (a conditional update, so two parents finishing at once queue it once) and its message is added, relayed after the commit; nothing left unfinished → build `succeeded`.
- **failed, with an attempt left** (`attempt ≤ failureStrategy.jobRetryCount`) — the job goes back to `queued` as `attempt + 1`: its failure kept as the last one, its inputs pinned again when it's claimed, its outputs still locked for it, and its message added with a new BullMQ id (`<rid>_<attempt>`). The new attempt's runtime opens its own transactions; the failed one's runtime aborted what it wrote, or its leases lapse. No event: the job hasn't failed.
- **failed, no attempt left** — the job is `failed`. After the commit its transactions are aborted, and `cancelForFailure` cancels what the build's `failureStrategy.onJobFailure` says — `cancel-descendants`: the unfinished jobs among `Plan.getDescendants(plan, job)`; `cancel-build`: every unfinished job — withdrawing their messages; nothing left unfinished → build `failed`. Then the canceled jobs' transactions are aborted.

**Silent jobs** (`@Sweep(Forge.Sweep.SilentJobs.Definition)`, `ForgeService.sweepSilentJobs`, every minute — [jobs.md](jobs.md) §4). `RunJobProcessor` heartbeats every 10 s; a `running` job with no heartbeat for 2 minutes has lost its runner (the server restarted mid-job), and is finished as failed ("Its ForgeAgent stopped reporting for 2 minutes", the message not yet renamed), through the same path: retried or failed. Nothing is swept in the server's first 2 minutes, since heartbeats can't be recorded while it's down. An attempt that finished meanwhile is left as it is. If its runner was alive after all, its next heartbeat for the old attempt says it isn't running, which deletes the pod, and its late `finish` gets `null`.

**Canceling** (`ForgeService.cancelBuild`): needs write on every target (asserted first — under RLS alone a viewer's cancel would match no rows). **Mark first**: the build and its unfinished jobs go `canceled` (their messages withdrawn), then their transactions are aborted — in that order so a running job can't still finish once its outputs are being released (finish needs the job `running`; a late one gets `null`, which the runner takes as "canceled while it ran"). `cancelForFailure` does the same. A running job's next heartbeat says it isn't running, and the runner deletes its pod.

The data never passes through the server's orchestration or its runner: the job's pod registers its files on the open transactions; `finish` only commits them; a child reads its parents' outputs because its inputs are pinned to the newest committed versions when it starts.

### A job's state, and what each crash leaves — planned

Every arrow is one write to `forge.job`, by the component named on it. The dotted boxes are what a crash at that point leaves behind, and what repairs it.

```mermaid
stateDiagram-v2
    direction LR

    [*] --> waiting: server · initializeBuild (not a root)
    [*] --> queued: server · initializeBuild (a root)
    waiting --> queued: server · last parent's finish
    queued --> running: claim (pins inputs) · message acked
    running --> succeeded: finish (commit outputs)
    running --> queued: finish failed or silent · retry left · attempt + 1
    running --> failed: finish failed or silent · no retry left
    waiting --> canceled: cancel or a parent failed
    queued --> canceled: cancel · message acked
    running --> canceled: cancel · the next heartbeat deletes the pod
    succeeded --> [*]
    failed --> [*]
    canceled --> [*]
```

| Crash | Postgres says | Redis has | What repairs it |
|---|---|---|---|
| server, before `initializeBuild` commits | nothing | nothing | the request failed; its open transactions are aborted |
| server, after the commit, before relaying | `queued`, its message unsent | nothing | the outbox sweep sends it within a minute |
| server, after sending, before marking the message sent | `queued`, its message unsent | `rid_attempt` | the runner claims it; the sweep's resend is ignored (same id) |
| Redis loses the message — any Redis restart, as it has no persistence | `queued`, its message sent, not acked | nothing | the sweep sends again a message unacked for over 2 minutes |
| server, after `claim`, while the pod runs | `running` | done | heartbeats stop → the silent-jobs sweep: retry (`attempt + 1`, `queued`) or `failed`; the pod stays until its lifetime ends |
| the job's process (non-zero exit, out of memory, no image) | `running` | done | the runner returns `failed` → retry or `failed` |
| server, after the process exited, before `finish` commits | `running` | done | the silent-jobs sweep fails or retries the job — the outputs stay uncommitted |
| a stale runner's late `finish`, after a retry began | `running`, a newer `attempt` | — | rejected: `claim` and `finish` only count for the current attempt (the fencing token) |

`attempt` counts executions, not deliveries: only a retry raises it. Duplicate sends and refused duplicate messages leave it alone.

**Lock order: the build, then its jobs.** Every transaction that changes both (`finishJob`, `cancelForFailure`, `cancelBuild`) locks the build row (`BuildRepository.lock` / `lockForJob`, `SELECT … FOR UPDATE`, which return the build) before touching any job row. In mixed orders, a cancel racing the agent finishing a build's last job deadlocks (Postgres aborts one, 40P01 → a 500); in one order one waits for the other, and the loser gets its 409.


## 5. Running jobs — built (2026-12-02), runners since 2026-12-04

Runners, the job token, reading and writing data: [forge-runtimes.md](forge-runtimes.md). Pods, sleeping, volumes: [kubes.md](kubes.md). Until 2026-12-02 a ForgeAgent per machine did this with `docker run`; until 2026-12-04 each job ran a runtime program of its application's, talked to over stdio. Now Forge makes the job's pod and hands it to its application's runner.

**Taking a job.** `RunJobProcessor` (`services/run-job/`, in `RunJobModule`, which only the server imports) consumes `forge.run-job` with `FORGE_JOB_SLOTS` jobs at once (2 by default). Placement is Kubernetes': a pod waits for a node with room for its `requests` (half a core, half a GB), and its `limits` are the recipe's `compute`. GPU or big-memory jobs would get a node selector from the recipe; not planned yet.

**One attempt**, in `handle`:

1. `forge.claimJob(rid, attempt)`; `null` (not waiting to be claimed: a duplicate message, a canceled build) → `skipped`.
2. A Kubes job from `Forge.Runtime.getJobSpec(recipe, QUARRY_IMAGE_TAG)` — the type's image, the recipe's compute, the type's cache volume at `/cache` — with what the type's `@ForgeJobSpec` adds (files, setup, environment).
3. The type's `@ForgeJobRunner` gets the claim and the Kubes job, does the work through execs, and returns `{ status, failure }`. A type with no runner fails the job.
4. Meanwhile `forge.heartbeatJob` every 10 s; once the job isn't running (canceled), its pod is deleted.
5. Anything that threw (no image, no room, a runner's failure) is the attempt's `failed` outcome, with its message: the one catch.
6. The pod is deleted; `forge.finishJob(rid, { attempt, status, failure })`; `null` (canceled while it ran) → `skipped`.

**Logs:** a job's stderr goes to the server's log, and its last lines into a failure's message; archiving it (`log_key`) and showing it live in the Builds app are still to do.

### Environments

Every job runs in Quarry's own image, `quarry/python-transforms` (Python, uv, git, Quarry's Python package), at the server's release. A project's environment is installed in the job from its `uv.lock` (`uv sync --frozen`), with uv's cache on the type's cache volume. **Not built:** an **environment image** per lock — the base plus a layer installing the workspace's `uv.lock`, keyed by the lock's hash, built once by checks — to skip that install; later a CUDA variant.

## 6. The plan's graph — built in `Forge.Build.Plan`; D2, kept apart, planned

**Built** (`@quarry/shared/domain/Forge`, unit tests in `Forge/tests/`): pure functions over the plan, knowing nothing about Postgres, containers or the queue.

```ts
Forge.Build.Plan.create(recipes)                       → Plan { roots, children }   // a cycle throws Plan.CycleError (helpers.ts: createPlan)
Forge.Build.Plan.getParents(plan, node)                → the nodes it waits for
Forge.Build.Plan.getReadyChildren(plan, node, succeeded) → its children whose parents all succeeded   // "AND", the only policy
Forge.Build.Plan.getDescendants(plan, node)            → a Set: what a failure cancels, with cancel-descendants
```

**Planned — D2.** As PretzelGraph's S2 engine is apart from what runs on it, the graph algorithm would know nothing about recipes or datasets either: the same functions over plain nodes (`D2.buildGraph`, `D2.getReady`, `D2.getDescendants`), with `Forge.Build.Plan` a thin use of them.

Forge uses it with durable state (statuses in Postgres, advanced by "job finished"). A later in-memory runner — microtasks and hooks, S2-style — can use the same D2 for short runs in one process, such as a Pipeline Builder pipeline's own steps while its single job runs:

| Level | Nodes | Runs for | Runner |
|---|---|---|---|
| Build | recipes — a job each, in containers | minutes to hours, across machines | durable (Forge) |
| Inside one job | a pipeline's steps | seconds to minutes, one process | in-memory |

## 7. Provenance

Each output transaction records what produced it:

```
/Sales/clean/orders  transaction #12
  job:      ri.forge.main.job.…
  code:     workspace ri.code-workspace.main.workspace.… at commit a1b2c3d, function clean_orders
  inputs:   /Sales/raw/orders     transaction #40
            /Sales/raw/customers  transaction #7
```

Version-aware lineage: any version of a derived dataset names the exact code and input versions that produced it. A transaction points at the **job** (what ran — that attempt, its pinned inputs, its logs), not the recipe (what should run); the recipe is one hop away. Jobs record the versions they read and wrote (`forge.job.inputs`, `outputs`); Catalog never reads Forge's tables.

Planned in Catalog (decided 2026-10-24): `TransactionService.produced_by` (the resource that wrote it — the workspace) and `catalog.transaction_input`. **Not like this yet:** the transaction has a free-form `provenance jsonb`; syncs write `{ syncRid, syncRunRid }`, builds `{ buildRid, jobRid }`.

The dataset viewer then shows, as in Foundry's About panel: **Updated … by** the user who started the build (or the schedule's owner); **Updated via** the workspace; **Inputs**, the input versions. A job acts as a **delegate** of whoever started the build, so Gatekeeper decides what it may read and write, as for sync runs.

## 8. What runs today

The Forge service, `applications/forge/server` (architecture-split.md, phase 3). A build runs end to end: `RunJobProcessor` claims its jobs and runs them in Kubes jobs, their runtimes read and write through signed URLs, finishing advances it ([forge-runtimes.md](forge-runtimes.md)).

| Endpoint | Audience | What |
|---|---|---|
| `POST /api/forge/builds` | users | A manual build on main — [§4](#creating-it--built); `failureStrategy` defaults to `{ onJobFailure: 'cancel-descendants', jobRetryCount: 0 }` |
| `GET /api/forge/builds?datasetRid=&limit=` | users | Builds the caller can see, newest first; with a dataset, those targeting it |
| `GET /api/forge/builds/:rid` | users | The build (with its plan) and its jobs, by RID |
| `POST /api/forge/builds/:rid/cancel` | users | Write on every target; marks the build and its unfinished jobs canceled, then aborts their transactions |
| `GET /api/forge/jobs/:rid` | users | One job |
| `GET /api/forge/recipes/current?datasetRid=&branch=` | users | What computes the dataset there, or null |
| `GET /api/forge/jobs/:rid/signed-input-urls` | the job's runtime (`Forge.API.Runtime`, the job's token) | Each pinned input's files as signed read URLs (Catalog's `getSignedReadUrls`) |
| `POST /api/forge/jobs/:rid/outputs/:datasetRid/signed-url` | the job's runtime | A signed URL to PUT one output file (`getSignedWriteUrl`) |
| `POST /api/forge/jobs/:rid/outputs/:datasetRid/files` | the job's runtime | Registers an uploaded file on the output's open transaction (`registerFile`) |
| `ForgeService.getBuild` (injected) | the realtime gateway | The build, as the socket's user |

The `/api/forge/…` routes are Forge's controllers, on the server; the runtime's three need the job running and one of its outputs (409 / 404 otherwise), and Catalog checks read or write on the dataset as the job's user.

Publishing has no endpoint: producers in other applications — Code Workspaces' checks, Data Connection's syncs — inject `ForgeService` and call `publishRecipes(principal, producerRid, branch, recipes)`.

**Live updates** (`Forge.Event`, realtime.md). Every change to a job is announced on its build's channel, `forge:build:<buildRid>`, as `forge:job:updated` with the job as it is now (`Forge.Event.Job.Updated`) — emitted by the server, whoever changed the row, right after the commit: initializing (all jobs), `claim`, `finish` (the job and the children it queued), failing and canceling (the canceled jobs). Not heartbeats. It's a nudge for the UI, not the record: a lost event only means a later refetch, and nothing acts on these events but pages. ForgeAgents never publish. Subscribing needs to see the build (discover on one of its targets).

**Layout** — one service per concept, one controller per audience (AGENTS.md §11). `src/index.ts` is what other packages see: `ForgeModule`, `ForgeService` and the `PublishedRecipe` type. `ForgeModule` (`services/forge/forge.module.ts`) provides every concept's service, registers every controller, imports `CatalogModule`, and exports `ForgeService` alone — the other services are Forge's own. Under `src/services/`:

| Concept | Service | Controllers |
|---|---|---|
| `forge/` — builds | `ForgeService`: `initializeBuild`, `listBuilds`, `getBuild`, `cancelBuild`, `finishJob`; `publishRecipes` for other applications. `claimJob`, `heartbeatJob` for `RunJobProcessor` | `controllers/http.controller.ts` — `ForgeController` (users: builds, `recipes/current`) |
| `job/` — jobs | `JobService`: `getJob`, `getJobs`, `listByBuild`, `listSilent`, `heartbeatJob`, `getBuiltWith` | `http.controller.ts` — `JobController` (users) |
| `run-job/` — running them (server only) | `RunJobProcessor`; the `@ForgeJobRunner` and `@ForgeJobSpec` decorators other applications mark their runners with | — |
| `recipe/` — recipes | `RecipeService`: `publish`, `getCurrent` (null if none), `getCurrentForEach` (by RID; 409 if a dataset has none), `get` (404) | — (other applications publish through `ForgeService.publishRecipes`) |

`forge/repository/` — `forge.repository.ts`, the facade over the `forge` schema (`initializeBuild`, `cancelBuild`, `cancelForFailure`, `claimJob`, `finishJob`: the writes that change builds and jobs together, each one transaction), over `build.repository.ts`, `job.repository.ts`, `recipe.repository.ts`. It adds and acks jobs' messages (`Forge.DurableQueue.RunJob`) in those same transactions — `enqueueJobs` / `withdrawJobs`, with `Forge.Job.getQueueMessage` and `Forge.Queue.RunJob.getQueueJobId`. Its writes return what they touched: `JobRepository.insert` the jobs by RID, `BuildRepository.lock` / `lockForJob` the build. `forge.db.ts` beside it. Each service emits its job events inline, after its commit: `realtime.emitEvent({ ...Forge.Event.create('forge:job:updated', { job }), channel: Forge.Event.getChannel(job.buildRid) })`. What Forge asks of datasets goes through `CatalogService` (`assertNotEmpty`, `get`, `getLatestTransactions`); a job's outputs are opened and committed by its runner, as the job's token (`DatasetsOutputMiddleware`, Catalog's).

**Running jobs** — `RunJobProcessor` (§5). Initializing a build schedules its roots (their messages in the outbox), and the durable queue sends them to `forge.run-job` (BullMQ id `<rid>_<attempt>`). Finishing a job, `ForgeService.finishJob`:

- **on success, commits the job's outputs** — inside the database transaction that records the job succeeded and schedules its children (Catalog's `commitTransactions` call: Catalog commits in its own transaction, just before Forge's commits), so a child is never claimed before its parent's output is a new version. If Forge's commit fails after Catalog's, the job is stuck `running` — *Unverified* in architecture-split.md, phase 3. The files were uploaded and registered while the job ran ([forge-runtimes.md](forge-runtimes.md), phase 4); each output's schema is the one its files' footers gave;
- on success, schedules each child whose parents have all succeeded (`Forge.Build.Plan.getReadyChildren`), adding its message, and relays it;
- on a failure with no attempt left, aborts the job's outputs and cancels what `failureStrategy.onJobFailure` says (its descendants, or the whole build), then aborts theirs; the finished job's own event goes out first, so events follow the order of the commits;
- no job left unfinished → the build succeeded (or failed).

Relay sweep verified 2026-10-27 (before the move to the durable queue, which replaced it — its tests now: `test/forge/delivery`): a job set back to `scheduled` with no message in Redis, and a job `queued` 5 minutes ago whose message was deleted — one sweep relayed both (`{ relayed: 2 }`), a ForgeAgent then ran them and the build succeeded; the agent token is refused on the sweep endpoint (401).

Verified 2026-10-27 with the agent running — events: `A:scheduled → B:waiting → A:queued → A:running → A:succeeded → B:scheduled → B:queued → B:running → B:succeeded`; through `/socket`, the build's channel accepted and an unknown build's refused. Also: a two-recipe build (B reads A's output) ran A, then B; both went scheduled → queued → running → succeeded; the build succeeded; the outputs were aborted and the datasets left at sequence 0; a repeated finish was accepted, a wrong attempt and a second start refused (409).

**Sibling jobs finishing at once** (noted 2026-10-27, fixed 2026-10-29): `finishJob` reads the build's jobs, then schedules children and ends the build; under READ COMMITTED with no lock, two siblings finishing together could each still see the other `running`, so neither ended the build and a child of both was never scheduled. Now `finishJob`, `cancelForFailure` and `cancelBuild` lock the build row (`SELECT … FOR UPDATE`) before touching any job row — always build first, so they can't deadlock — and siblings take turns. Not covered by a test: two finishes in the test harness didn't overlap even without the lock, so a test couldn't fail.

**Next:** `log_key` and logs; D2 as its own engine; `environment` on code-workspace recipes; scoping the job's token to the job (today a user token for the build's starter). **Later:** upstream and connecting builds (a recursive query collecting the plan), staleness and `forceBuild`, dataset branches other than main, syncs publishing recipes. Schedules are built: [schedules.md](schedules.md).
