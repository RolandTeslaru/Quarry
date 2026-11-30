# OS Environs

_Decided 2026-11-30, being built for Data Connection's probes only ([data-connection.md](data-connection.md) §6,
[connectors.md](connectors.md)). Built so far: the domain (`OSEnvironment`: `Environ`, `Node`, `Image`) and the
`os_environment` schema. Everything else here is the design._

**OS Environs** is one service for "run this image somewhere", whoever asks: Forge's jobs, Code Workspace's checks
and IDE sessions, Data Connection's probes, later AI agents with machines of their own. Its domain is
`OSEnvironment`; its unit is the **environ**, one running (or stopped) container. An environ is either:

- **ephemeral**: pushed onto a queue, run once by whichever node or worker takes it, gone when it exits (a Forge job,
  a check);
- **stable**: created once, kept, stopped when idle and started again without being rebuilt (an IDE session, a
  connector type's probe environment).

"Environ" rather than "environment": environment already means the Python environment everywhere in the code (the
workspace's environment, `UV_PROJECT_ENVIRONMENT`). An environ is the machine that environment lives in.

---

## 1. Why: what's repeated today

Two pieces of code drive Docker, for three kinds of container, each of which builds its environment its own way:

| Container | Driven by | Lifetime | Environment built by |
| --- | --- | --- | --- |
| Forge job (syncs, transforms, Holocron) | `forge/agent/src/run-job/job-containers.ts`, its own `docker run --rm` | ephemeral | the runtime, in TypeScript: `git-process.ts` clone, `python-process.ts` `uv sync --frozen --no-dev` |
| Check run | `code-workspace/worker/src/docker-driver.ts`, via `CheckRunner` | ephemeral | `docker/code-workspace-ide/bin/quarry-check-setup` (shell), then a `uv sync --frozen` step in `quarry-ci.yml` |
| IDE session | `docker-driver.ts`, via `SessionManager` | stable: stopped when idle | `quarry-session-setup` (shell): clone on first open, venv if missing, `uv sync` |

Probes would be a fourth (stable, one per connector type, `exec` per probe). AI agents with their own machines would
be a fifth. Each new one copies the container lifecycle (create, idle, stop, start, remove, find leftovers after a
restart) again.

Also inconsistent today: checks run in the **IDE** image, builds in the **runtime** image, so a check can pass on
packages a build won't have.

---

## 2. Example

Data Connection's Postgres probes, and a sync of the same source, both through OS Environs:

```ts
// Each probe: the environ for Postgres's template, version 1, created the first time any Postgres probe runs.
const environ = await osEnvironments.ensureStable(DATA_CONNECTION, 'postgres:1', {
    image:       'quarry/connector:postgres-1',
    compute:     { cpuCores: 0.5, memoryGb: 1 },
    idleMinutes: 10,
});

// One process in it, started first if it was stopped. stdin in, stdout back.
const result = await osEnvironments.exec(DATA_CONNECTION, environ.rid, {
    command: ['python', '-m', 'quarry.data_connection.run', 'explore'],
    stdin:   JSON.stringify({ sources, arguments: {} }),
});

// A sync: Forge pushes an ephemeral environ onto the queue, and doesn't wait for it.
await osEnvironments.pushEphemeral(FORGE, {
    image:   'quarry/code-workspace-runtime',
    compute: { cpuCores: 1, memoryGb: 4 },
    env:     { QUARRY_JOB_RID: job.rid, QUARRY_TOKEN: token },
});
```

`os_environment.environ`, after both, on a setup with two nodes (`mac` and `overlord`):

| rid | owner | key | image | node | state | last_active_at | exit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ri.os-environment.main.environ.01a3…` | data-connection | `postgres:1` | `quarry/connector:postgres-1` | `overlord` | running | 12:04 | |
| `ri.os-environment.main.environ.01a4…` | forge | | `quarry/code-workspace-runtime` | `mac` | exited | 12:05 | 0 |

The probe environ was placed on `overlord` when it was created; the sync went to whichever node had room when it was
pulled. Ten minutes without an `exec`, the probe environ is `stopped`: its filesystem kept, so the next probe only
starts it.

---

## 3. The model

**Nodes: the machines you own.** A node is one machine (your Mac, overlord) running one `OSEnvironmentNode` process,
as Kubernetes' nodes run a kubelet. When it starts it registers its name and where it's reached
(`os_environment.node`), and it talks to its own Docker. It runs both kinds:

- **stable environs**, placed on it by the service when they're created (`Environ.nodeRid`). The service calls the
  node over HTTP, across Tailscale, to create, start, stop and exec into them, because only that machine has their
  filesystem;
- **ephemeral environs**, pulled from the queue whenever it has room.

**One budget per node.** A node declares how much of its machine it gives to environs: on overlord, less than the
whole machine, since it also runs Postgres, Redis and SeaweedFS, and a 16 GB build mustn't starve them. A running
stable environ reserves its `compute` from that budget (a stopped one frees it, its disk stays); the node pulls an
ephemeral environ only when the rest of the budget fits it. One process, one budget: nothing to coordinate.

**Workers: capacity you don't own.** An `OSEnvironmentWorker` runs ephemeral environs only, and has no identity: it
pulls from the same queue, runs the container, and is added or removed freely (cloud spot instances, a burst of rented
machines). Nobody ever calls a worker, so everything goes out from it: it reports the container's exit, holds a lease
on what it runs (if the worker dies, the lease runs out and the environ is `lost`), learns of a cancel in the lease
renewal's reply, and streams the logs out. A machine you own runs a node, never a worker: workers come only when
something needs more than the nodes have.

**Ephemeral environs** go onto the queue. Whoever takes one creates the container and doesn't wait on the work:
whatever the image does (a Forge job claiming and finishing itself), it does over HTTP with its own token. The node or
worker still watches the **container** (§4): it records the state, the exit code, the reason (`OOMKilled`, image pull
failed, timed out), and where its logs are. `pushEphemeral` writes the environ's row (`queued`) before anyone takes it;
taking it records where it runs.

**Stable environs** have a row for their whole life, and are tied to the node they were placed on: a stopped
container's filesystem lives on that machine, which is what makes waking cheap. Placement is decided once, at
creation, by the service: today the only node; with several, one whose free budget fits the environ's `compute` and
whose labels match (a GPU, a network). If the node is gone, the environ is created again elsewhere, from scratch.

**Logs.** Every environ's stdout and stderr, streamed while it runs and archived to object storage when it exits.
Forge's job logs, check logs and probe logs would all be environ logs.

**Drivers.** What a node or worker uses to run containers: Docker first; Fly Machines (which has both kinds natively:
auto-destroy machines, and machines stopped and started with their volume); Kubernetes later, a cluster behind it
placing environs itself, for installs that already run one. A driver covers create, start, stop, remove, exec, list
by label, logs, and how a port is reached.

---

## 4. Liveness

One mechanism for every environ, whatever image it runs, and **images never heartbeat**. An image that had to would
need an OS Environs client inside it (the runtime, the connector, the IDE, any third-party image an AI agent runs), and
OS Environs would stop being indifferent to what runs inside. Kubernetes splits it the same way: the kubelet's node
lease, container status, liveness probes.

1. **Each node heartbeats for itself,** about every 10 s: one beat for the machine, listing the environs it runs. A
   node whose beats stop (for 40 s, say) is lost, and every environ on it with it. A restarted node's first beat
   re-reports what it still runs. A worker has no beat of its own: its lease on each environ it runs is its liveness.
2. **Exits are events, seen at once.** The node or worker watches its containers through the driver (`docker events`,
   `wait`): exited 0, exited non-zero, OOM-killed, image pull failed, killed at its time limit, canceled. Each is
   reported the moment it happens, with its reason and exit code, not after a missed beat.
3. **Hung but not dead: an optional liveness check per environ,** declared at creation:
   `liveness: { exec: ["curl", "-f", "localhost:3000/healthz"], everySeconds: 30, failures: 3 }`. The node or worker
   runs it; after `failures` in a row it kills the container and reports it `unhealthy`. For an IDE session whose VS
   Code froze; most environs declare none.

Whichever it was, the owner hears it the same way: a **durable event** ([durable-queues.md](durable-queues.md)) on its
own queue, `environ.exited { rid, exitCode, reason }` or `environ.lost { rid, reason: node-lost | lease-expired |
unhealthy | never-started }`. Durable, because a lost one would leave the owner waiting forever. The owner decides
what it means:

| Owner | On `environ.exited` or `environ.lost` |
| --- | --- |
| Forge | a job that hadn't finished: fail it with the reason, or retry it if it was lost, as its silent-jobs sweep does today |
| Code Workspaces | a session: mark it stopped; a check: fail the run with the reason |
| Data Connection | its probe environ: create it again on the next probe |

An ephemeral environ that exits 0 still sends its event: the work has usually reported already (Forge's `finish`), so
the owner takes it as confirmation, or as a failure if the work never reported.

**What it replaces:** Forge's job heartbeats (`heartbeat_at`), its silent-jobs sweep, and cancellation carried in the
heartbeat's reply (Forge calls `cancel(environ)` instead, and hears `exited` with reason `canceled`); the Code
Workspace worker's search for leftover containers by label after a restart. Forge keeps only what's about the work:
claim and finish.

---

## 5. The API

| Call | For |
| --- | --- |
| `ensureStable(key, { image, compute, idleMinutes, ports, liveness })` | the owner's environ with that key, created and placed the first time: a probe environment, a session, an AI agent's machine |
| `exec(environ, { command, env, stdin })` | a probe; a session's setup with a fresh token. Starts the environ if it's stopped |
| `start(environ)`, `stop(environ)`, `remove(environ)` | explicit lifecycle; idle stops happen on their own |
| `getEndpoint(environ, port)` | where a port is reached: the node's address and a host port on Docker, a private address on Fly (the IDE proxy needs it) |
| `pushEphemeral({ image, compute, env, liveness })` | a Forge job, a check |
| `cancel(environ)` | an ephemeral one: kill it; a stable one: stop it |
| `getLogs(environ)` | live while it runs, archived after |

Every call takes a principal, as other services do: an environ is its owner's, and only its owner (or an admin)
can exec into, stop or remove it. Two first calls of `ensureStable` with one key at once: `UNIQUE (owner, key)` lets
one create it, and the other finds it.

OS Environs knows nothing about what runs inside: no git, no uv, no Forge. Images and their setup scripts stay the
callers'.

---

## 6. What it doesn't solve on its own

- **Building environments from scratch.** Cloning and `uv sync` happen inside the container; OS Environs only starts
  it. That's fixed separately: one base image and one setup path for checks, sessions and jobs, and the environment
  image per lock hash from [forge.md](forge.md) §5 (built once by checks, shared by every job with the same lock).
- **Forge's runtime protocol.** Today the ForgeAgent claims a job, then drives the runtime over stdio (ready, run) and
  reports its result. With nodes and workers nothing in the middle knows Forge, so the runtime would claim and finish
  its own job over HTTP, and its liveness would come from environ events (§4). A change to
  [forge-runtimes.md](forge-runtimes.md), not just moved code.
- **Images on another machine.** A node on overlord needs the images built on the Mac: built for its architecture
  (`linux/amd64` with `docker buildx` if the Mac is Apple Silicon), then pushed to a registry or copied over.
- **Reaching the server from another machine.** Containers call `QUARRY_SERVER_URL`, `host.docker.internal` today,
  which on overlord would be overlord itself: a node elsewhere gives its containers the server's Tailscale address,
  and the server listens on it.
- **Networks a source sits behind.** Foundry's agents run inside a customer's network to reach its systems. A node
  per network fits the model (a node with a network label, environs asking for it), but nothing here designs it.

---

## 7. The order

1. ~~The domain and the schema~~ (built: `OSEnvironment`, `os_environment.environ` and `.node`).
2. The node process with the Docker driver, on the Mac: registering, `ensureStable`, `exec`, idle stops.
3. Probes, as stable environs, one per connector type and template version: new code, nothing to migrate.
4. overlord as a second node, with a budget below its whole machine.
5. IDE sessions, off `SessionManager` (needs `getEndpoint` for the IDE proxy).
6. Forge jobs, as ephemeral environs from the queue, with the runtime protocol change.
7. Checks; at the same time, checks move to the runtime image.
8. Workers, when something needs more than the nodes have; a Fly or Kubernetes driver.

---

## 8. Open questions

- **Queues:** one per compute class, or one queue with requirements a node matches against its budget. Plain queues
  (a lost push leaves its row `queued`: a sweep of old queued rows reports them `environ.lost`, `never-started`) or
  durable ones.
- **Node and worker auth:** each needs its own credential. Designed for nodes: one access token each, issued and
  checked by Identity ([access-tokens.md](access-tokens.md)); workers perhaps one per pool.
- **Quotas:** how many stable environs an owner may keep, and how much stopped disk.
- **Images:** who builds and publishes them (the connector images per template version, the lock-hash images), and
  where a remote node pulls them from.
- **Who owns an AI agent's environ:** the user it acts for, or the agent's own account.
