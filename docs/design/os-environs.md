# OS Environs

_Idea, 2026-11-30. Not planned for building yet: written down so it isn't lost. Came up while designing probes for
Data Connection's connector templates ([data-connection.md](data-connection.md) §6, [connectors.md](connectors.md))._

**OS Environs** would be one service for "run this image somewhere", whoever asks: Forge's jobs, Code Workspace's
checks and IDE sessions, Data Connection's probes, later AI agents with machines of their own. An **environ** is one
running (or stopped) container. It's either:

- **ephemeral**: pushed onto a queue, run once by whichever agent takes it, gone when it exits (a Forge job, a check);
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
// Once per connector type and template version: a stable environ, created the first time a Postgres probe runs.
const environ = await osEnvirons.createStable(DATA_CONNECTION, {
    image:   'quarry/connector:postgres-1',
    compute: { cpuCores: 0.5, memoryGb: 1 },
    idle:    { stopAfterMinutes: 10 },
    labels:  { owner: 'data-connection', connector: 'postgres' },
});

// Each probe: one process in it, started if it was stopped. stdin in, stdout back.
const result = await osEnvirons.exec(DATA_CONNECTION, environ.rid, {
    command: ['python', '-m', 'quarry.data_connection.run', 'explore'],
    stdin:   JSON.stringify({ sources, arguments: {} }),
});

// A sync: Forge pushes an ephemeral environ onto the queue of its compute class, and doesn't wait for it.
await osEnvirons.pushEphemeral(FORGE, {
    image:   'quarry/code-workspace-runtime',
    compute: { cpuCores: 1, memoryGb: 4 },
    env:     { QUARRY_JOB_RID: job.rid, QUARRY_TOKEN: token },
    labels:  { owner: 'forge', job: job.rid },
});
```

`os_environ.environ`, after both:

| rid | kind | owner | image | agent | state | last_active_at | exit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ri.os-environ.main.environ.01a3…` | stable | data-connection | `quarry/connector:postgres-1` | `mac-1` | running | 12:04 | |
| `ri.os-environ.main.environ.01a4…` | ephemeral | forge | `quarry/code-workspace-runtime` | `mac-1` | exited | 12:05 | 0 |

Ten minutes without an `exec`, the stable one is `stopped`: its filesystem kept, so the next probe only starts it.

---

## 3. The model

**Agents.** An `OSEnvironAgent` runs on each machine that runs environs, with that machine's compute (big memory,
GPU, …). Agents have slots and pull work when one is free, as ForgeAgents do today. They're the only thing that talks
to a driver.

**Ephemeral environs** go onto a queue per compute class. An agent takes one, creates the container, and doesn't wait
on the work: whatever the image does (a Forge job claiming, heartbeating and finishing itself), it does over HTTP with
its own token. The agent still watches the **container**: it records the state, the exit code, the reason
(`OOMKilled`, image pull failed, timed out), and where its logs are. Without that, a container that dies before it
starts is only noticed when the work's lease expires, with no reason, and a cancel can't find what to kill.

**Stable environs** have a row for their whole life, and are tied to the agent that created them: a stopped
container's filesystem lives on that machine, which is what makes waking cheap. `start` and `exec` always go to that
agent. Placement is decided once, at creation; if the machine is gone, the environ is created again elsewhere, from
scratch.

**Logs.** Every environ's stdout and stderr, streamed while it runs and archived to object storage when it exits.
Forge's job logs, check logs and probe logs would all be environ logs.

**Drivers.** What an agent uses to run containers: Docker first; Fly Machines (which has both kinds natively:
auto-destroy machines, and machines stopped and started with their volume); Kubernetes later. A driver covers create,
start, stop, remove, exec, list by label, logs, and how a port is reached.

---

## 4. The API

| Call | For |
| --- | --- |
| `createStable(image, { compute, ports, idle, labels })` | a session, a probe environment, an AI agent's machine |
| `exec(environ, { command, env, stdin })` | a probe; a session's setup with a fresh token. Starts the environ if it's stopped |
| `start(environ)`, `stop(environ)`, `remove(environ)` | explicit lifecycle; idle stops happen on their own |
| `getEndpoint(environ, port)` | where a port is reached: a host port on Docker, a private address on Fly (the IDE proxy needs it) |
| `pushEphemeral(image, { compute, env, labels })` | a Forge job, a check |
| `cancel(environ)` | an ephemeral one: kill it; a stable one: stop it |
| `getLogs(environ)` | live while it runs, archived after |

Every call takes a principal, as other services do: an environ is its owner's, and only its owner (or an admin)
can exec into, stop or remove it.

OS Environs knows nothing about what runs inside: no git, no uv, no Forge. Images and their setup scripts stay the
callers'.

---

## 5. What it doesn't solve on its own

- **Building environments from scratch.** Cloning and `uv sync` happen inside the container; OS Environs only starts
  it. That's fixed separately: one base image and one setup path for checks, sessions and jobs, and the environment
  image per lock hash from [forge.md](forge.md) §5 (built once by checks, shared by every job with the same lock).
- **Forge's runtime protocol.** Today the ForgeAgent claims a job, then drives the runtime over stdio (ready, run) and
  reports its result. With generic agents nothing in the middle knows Forge, so the runtime would claim, heartbeat
  and finish its own job over HTTP. A change to [forge-runtimes.md](forge-runtimes.md), not just moved code.
- **Networks a source sits behind.** Foundry's agents run inside a customer's network to reach its systems. An agent
  per network fits the model (an agent with a network label, environs asking for it), but nothing here designs it.

---

## 6. If it's built: the order

1. The service, its table, one agent with the Docker driver, on the Mac.
2. Probes, as stable environs, one per connector type and template version: new code, nothing to migrate.
3. IDE sessions, off `SessionManager` (needs `getEndpoint` for the IDE proxy).
4. Forge jobs, as ephemeral environs, with the runtime protocol change.
5. Checks; at the same time, checks move to the runtime image.
6. A Fly driver.

---

## 7. Open questions

- **Queues:** one per compute class, or one queue with requirements the agent matches. Plain queues (losing a push is
  recoverable: Forge's lease sweep retries the job) or durable ones.
- **Agent auth:** agents on other machines need their own credentials (today `FORGE_AGENT_TOKEN`); one per agent,
  revocable.
- **Quotas:** how many stable environs an owner may keep, and how much stopped disk.
- **Images:** who builds and publishes them (the connector images per template version, the lock-hash images), and
  where they're pulled from on a remote machine.
- **Who owns an AI agent's environ:** the user it acts for, or the agent's own account.
