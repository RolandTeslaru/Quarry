# Kubes

The [Kubes module](../../applications/kubes/microservice/src) manages workloads in the selected
Kubernetes namespace. The server calls `KubesService.environs` and `KubesService.jobs`. Both use
`KubernetesService` to manage pods and execute commands. For the image builds and cluster configuration,
see [local setup](../../README.md#enable-connectors-builds-and-code-workspaces).

It has two kinds of container:

- **an environ**: kept for its owner and found by key, asleep when idle, woken by its next exec, its directory kept on
  its own volume. An IDE session; a connector template's probe environment.
- **a job**: one piece of work, deleted by its owner when done, or by Kubernetes once its lifetime has passed. A Forge
  job; a check run.

Its pods only hold a process for the server to exec into (`sleep`, or the environ's own `command`): what runs in them,
and when, is decided in the server, by the owner, one exec at a time.

"Environ" rather than "environment": environment already means the Python environment everywhere in the code
(`UV_PROJECT_ENVIRONMENT`). An environ is the machine that environment lives in.

---

## 1. Who uses it

| Owner | Kind | Key / lifetime | Image | What runs |
| --- | --- | --- | --- | --- |
| Code Workspace: IDE sessions (`IDESessionService`) | environ | `ide-session:<workspace>:<user>`, asleep after `CODE_WORKSPACE_SESSION_IDLE_MINUTES` | `quarry/code-workspace-ide` | openvscode-server as its main process (`command`), port 3000 exposed; `quarry-session-setup` exec'd with a fresh token on each open |
| Code Workspace: checks (`RunCheckProcessor`) | job | the run's setup and steps at their timeouts | `quarry/code-workspace-ide` | `quarry-check-setup`, then each of `quarry-ci.yml`'s steps, one exec each |
| Data Connection: probes (`ProbeService`) | environ | `<template id>:<template version>`, asleep after 10 minutes | `quarry/python-transforms` | the connector template's files and their `uv sync`, once; then one exec per probe (Test, Explore, Preview), as `transform` (uid 1001) |
| Forge: jobs (`RunJobProcessor`) | job | 24 hours at most | `quarry/python-transforms` | handed to the recipe's runner: Code Workspace's (clone, setup, the transform), Data Connection's (a sync, its template's files written in), Holocron's (a generation) — execs, then one stream served by `StdioApp` ([forge-runtimes.md](forge-runtimes.md)) |

---

## 2. Example

A Postgres probe, then a Data Connection sync's Forge job, as their owners call Kubes:

```ts
// Data Connection: the environ for Postgres's template, version 3. Created and set up the first time any
// Postgres source is tested; after that, found by its key (woken if asleep).
const environ = await kubes.environs.ensure(DATA_CONNECTION, 'postgres:3', Probe.getEnvironSpec(Env.PROBE_IMAGE, files));

const { exitCode, stdout } = await kubes.environs.exec(DATA_CONNECTION, environ, {
    command: Probe.getCommand('test'),
    stdin:   JSON.stringify(request),
});

// Forge: a job for one attempt, the template's files written in and `uv sync` run (the runner's @ForgeJobSpec), handed
// to Data Connection's runner, which streams the sync's transform and serves its stdio.
const kubesJob = await kubes.jobs.create(FORGE, { ...Forge.Runtime.getJobSpec(recipe, Env.IMAGE_TAG), ...addition });

const stream = await kubes.jobs.stream(DATA_CONNECTION, kubesJob, Images.PythonTransforms.Command.Run);
const app    = new StdioApp(stream, [datasets.createDatasetsOutputMiddleware(principal, outputs, openings), stderr]);

app.write(handoff);

const syncExitCode = await app.listen();

await kubes.jobs.delete(FORGE, kubesJob);
```

What's in the cluster then (`kubectl -n quarry get statefulsets,jobs,pvc,svc`):

| Object | Name | Why |
| --- | --- | --- |
| StatefulSet | `kubes-environ-2949470fcc4b1b3aa4333f05` | the probe environ: replicas 1 while awake, 0 asleep |
| PersistentVolumeClaim | `work-kubes-environ-2949470fcc4b1b3aa4333f05-0` | its directory (`/work/connector`, the venv in it): kept while it sleeps |
| PersistentVolumeClaim | `quarry-cache-data-connection` | uv's cache, shared by every probe environ |
| Job | `kubes-job-5f1c9a0d2b7e4c81` | the Forge job; its pod `kubes-job-5f1c9a0d2b7e4c81-xxxxx` |
| PersistentVolumeClaim | `quarry-cache-forge-data-connection` | uv's cache, shared by every data-connection job |

The environ's StatefulSet carries everything Kubes knows about it, as annotations:

```yaml
kubes.quarry/key:            postgres:3
kubes.quarry/spec-hash:      9c41…          # what it was materialized from
kubes.quarry/state:          ready          # creating | ready | failed
kubes.quarry/idle-minutes:   "10"
kubes.quarry/last-active-at: 2026-12-02T10:31:07Z
```

---

## 3. The model

**Kubernetes is the only record.** No table: an environ is its StatefulSet, found by name, its state in annotations;
a job is its Job and pod. Labels (`kubes.quarry/owner`, `kubes.quarry/kind`, `app.kubernetes.io/managed-by:
quarry-kubes`) are how Kubes lists what's its. Everything lives in one namespace (`KUBES_NAMESPACE`, `quarry`),
created when the server starts.

**An environ's name is its owner and key, hashed:** `kubes-environ-<sha256(owner, key)[0:24]>`. Two requests for the
same key find the same StatefulSet: `create` answers 409 to the second, which then waits for the first to finish
materializing.

**Materializing** an environ: create the StatefulSet (and the shared volumes it mounts, made by the first to need
them), wait for its pod, write the spec's files into its directory, run its setup commands in order. Then its state is
`ready`. A spec whose hash differs from the one it was made from (the template's new files, another image) makes
`ensure` materialize it again: claimed with the StatefulSet's `resourceVersion` so only one request does it, its volume
cleared (`clear`: scaled to zero, its volume deleted), the new StatefulSet applied (server-side apply, field manager
`quarry-kubes`).

**Deleting.** `environs.deleteMany(owner, keyPrefix)` deletes every environ of the owner whose key starts with the
prefix: its StatefulSet, whose retention policy takes its volume, and its Service. A workspace's purge deletes its IDE
sessions this way (`ide-session:<workspace rid>:`). None left is fine.

**Sleeping and waking.** Every minute the server looks for environs idle longer than their `idleMinutes` and scales
them to zero. Their volume stays, so the next exec only scales them back to one and waits for the pod (the
first start pulls the image). `touch` keeps an environ awake without an exec (an IDE session in use).

**Ports.** An environ's `ports` are exposed by a NodePort Service of the same name, so `getAddress` gives the same
address while it sleeps and wakes: on Docker Desktop, `127.0.0.1:<node port>` (`KUBES_NODE_HOST`). The IDE proxy
reaches IDE sessions there. An environ with a main process of its own (`command`) can be `ready` only once it accepts
connections on `readinessPort` (a TCP readiness probe); one without runs `sleep`, kept alive for execs.

**Jobs** are a Job with one pod running `sleep` for the job's lifetime: work is done by execs into it, and the pod is
deleted when the owner is done. If the owner never deletes it, Kubernetes ends it when the lifetime passes
(`activeDeadlineSeconds`) and removes it after (`ttlSecondsAfterFinished`). A job's directory is an `emptyDir`.

**Exec** comes two ways. `exec` runs a process to its end, stdin in, its exit code, stdout and stderr back (a probe, a
check's step, a job's setup). `stream` leaves it running: its stdin to write to, its stdout's and its stderr's lines
as they're printed, and its exit; its stderr also goes to the server's own log. A Forge job's transform is streamed,
and served by `StdioApp`: its requests answered, its events handled, by middlewares ([forge-runtimes.md](forge-runtimes.md) §4).

An `exec` caller can set `maxOutputBytes` to cap stdout and stderr independently. Kubes drains both
streams, returns the captured prefixes and reports `truncated` if either stream exceeded its limit.
By default the timeout closes the connection. For commands in a persistent environment, set
`timeoutScope` to `process` to run under GNU `timeout` in the container. This requires an image with
Coreutils. Kubes reports a process group killed at the deadline as `timedOut` with exit code 124.

**Pods** drop every capability but `SETUID` and `SETGID` (so root can switch to `transform`, as the Python transforms
image's commands do with `setpriv`), never escalate privileges, and get the spec's `resources`: `requests` reserved by the scheduler, `limits` the most they may use. A
spec may set `runAsUser` (probes run as `transform`, 1001).

---

## 4. Settings

In the server's `.env` (`.env.example`):

| Setting | Default | |
| --- | --- | --- |
| `KUBES_CONTEXT` | the kubeconfig's current one | which cluster (`docker-desktop` locally) |
| `KUBES_NAMESPACE` | `quarry` | where every pod lives |
| `KUBES_NODE_HOST` | `127.0.0.1` | where NodePorts are reached from the server |
| `QUARRY_IMAGE_TAG` | `dev` | every image's tag: the server's release (`Images`, [forge-runtimes.md](forge-runtimes.md) §5) |

Locally: Docker Desktop → Settings → Kubernetes → Enable, provisioning "Kubeadm". Docker Desktop's cluster shares
Docker's images, so `npm run build:*` makes them available to pods without a registry, and `host.docker.internal`
reaches the Mac from a pod. With the cluster off, the server still starts; nothing that needs a pod works.

---

## 5. Kubes, a job's runner, or a Code Workspace

They answer different questions: Kubes is *where* something runs, a runner is *who drives* a Forge job, and a Code
Workspace is *where a user's code lives*. Which to reach for:

| You need… | Use | Example |
| --- | --- | --- |
| a container kept for someone, found again, asleep when idle | a Kubes **environ** | an IDE session; a connector type's probe environment |
| one piece of work in a container, deleted after | a Kubes **job** | a check run |
| a build's work: a recipe's job, with its lease, inputs and outputs | a **`@ForgeJobRunner`** in your application, given its Kubes job by Forge | a transform, a sync, a generation |
| code users write, version, review and test | a **Code Workspace**: its git repository, checks, IDE | Python transforms |
| Quarry's own code, the same for every instance | **baked into an image** (Quarry's Python package) | `quarry.holocron.generation` |
| Quarry's own code, rendered per instance | a **repository template**, written into the pod as files (`@ForgeJobSpec`) | a connector template with a sync's file |

A Code Workspace is for code that belongs to a user. Its machinery — a git repository, commits, a check run before
anything is published, an IDE — is what makes that code safe to change. Quarry's own generated code doesn't need any
of it, and pays for it: Data Connection kept a hidden workspace per source until 2026-12-04, so every sync waited for
a check run before its recipe existed, and its datasets' lineage named the workspace as their logic. Its syncs now
render their template straight into their job.

---

## 6. Cluster configuration

The server reads the current kubeconfig context unless `KUBES_CONTEXT` selects another one. It tries
to create `KUBES_NAMESPACE` at startup. Check the context before starting the server.
The [manifest builder](../../applications/kubes/microservice/src/manifests.ts) uses `IfNotPresent`.
A local image build only helps if the node can see that image. For remote nodes, provide compatible
images and confirm the selected tag is available to the cluster.

An IDE session needs a NodePort reachable from the server at `KUBES_NODE_HOST`. Jobs and sessions
also need routes back to the required services. See [runtime addresses](../../ARCHITECTURE.md#runtime-and-local-development).
Changing the environment specification can recreate the volume. Push work before changing the IDE
image tag. [Session lifecycle](code-workspaces/sessions.md) explains what survives a restart.

A job's stderr can reach the server log and the tail can appear in the failure message. Check the
pod state and the application runner separately. The cluster's network and policy configuration
determine which source systems the pods can reach.
