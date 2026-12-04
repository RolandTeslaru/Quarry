# Code Workspaces — how it works

_Written 2026-10-25 against the code as built (iteration 1 of [transforms.md](../transforms.md)). The design and its decisions are in transforms.md; these pages explain the running system, file by file._

A **Code Workspace** is a Git repository of Python transforms plus its environment, edited in VS Code in the browser. Iteration 1 covers creating one, editing it in a session, and **previewing** a transform on samples of its inputs. Nothing writes datasets yet (that's checks and builds, iteration 2).

| Page | What it covers |
|---|---|
| [creating.md](creating.md) | `POST /api/code-workspaces` → the template rendered, locked, committed, the row inserted |
| [sessions.md](sessions.md) | A session's life: a Kubes environ, setup, credentials, idle sleep, restart |
| [client-and-server.md](client-and-server.md) | What runs in the browser and what in the container, what each exposes, every channel between them (and the missing ones) |
| [workbench-bridge.md](workbench-bridge.md) | The IDE asking Quarry's page (pick a dataset in the Library selector) and getting the answer as a command's result |
| [ide-proxy.md](ide-proxy.md) | How the browser reaches VS Code: the secret path, the HTTP and WebSocket proxy |
| [authorization.md](authorization.md) | Every entry point and what Gatekeeper / RLS check there; tokens and their reach |
| [preview.md](preview.md) | Running a transform: the button → the runner the extension spawns → samples → the panel |
| [extension.md](extension.md) | The Quarry VS Code extension inside each session |
| [checks.md](checks.md) | CI on push — `quarry-ci.yml`, check runs in Kubes jobs, publishing recipes |

## The pieces

```mermaid
flowchart LR
    subgraph Browser
        page["Quarry page<br/>apps/code-workspaces<br/>(CodeWorkspaceSDK)"]
        ide["VS Code<br/>(iframe)"]
    end

    subgraph Server["Server :4000"]
        cws["CodeWorkspaceService<br/>+ controllers"]
        sm["IDESessionService"]
        gw["IDE proxy :4103<br/>/s/{secret}/"]
        kubes["KubesService"]
        git["GitController<br/>git http-backend"]
        lib["Library / Catalog<br/>by-path, sample"]
        gk["Gatekeeper + RLS"]
    end

    subgraph Session["Session pod, a Kubes environ (one per user per workspace)"]
        vsc["openvscode-server :3000"]
        ext["Quarry extension"]
        runner["python -m quarry.transforms.preview"]
        repo[("/workspace/repo<br/>working copy")]
    end

    pg[("Postgres<br/>code_workspace.workspace,<br/>library, gatekeeper, audit")]
    bare[(".data/git<br/>bare repositories")]
    s3[("SeaweedFS<br/>dataset Parquet")]

    page -- "REST /api/code-workspaces" --> cws
    cws --> gk
    cws --> sm
    sm --> kubes -- "Kubernetes API" --> Session
    ide -- "HTTP + WebSocket" --> gw --> vsc
    repo -- "git clone / push (Bearer)" --> git --> bare
    runner -- "by-path, sample (Bearer)" --> lib --> s3
    ext -- "by-path, path (Bearer)" --> lib
    cws --> pg
    gk --> pg
```

**Processes**

| Process | Package | Talks to |
|---|---|---|
| Server | `platform/server`, with Code Workspaces' module (`applications/code-workspace/microservice`) | Postgres, Redis (check runs from `code-workspace.run-check`), object storage, the bare repositories on disk, Kubernetes (sessions and check runs, through Kubes). Serves the API (4000) and the IDE proxy (`CODE_WORKSPACE_IDE_PROXY_PORT`, 4103 — for browsers) |
| Session pod | `images/code-workspace-ide` (image `quarry/code-workspace-ide:dev`) | The server, as the user (git, previews, the extension) |
| Check pod | the same image, one per check run | The server, as the pusher (git, the manifest) |
| Forge job pod | `images/python-transforms` (`quarry/python-transforms:dev`), one per job attempt | Nothing: driven by the server's execs; its outputs go straight to object storage by signed URLs |
| Browser | `platform/frontend` (`apps/code-workspaces`, `SDKs/CodeWorkspaceSDK`) | The server (REST), the IDE proxy (the IDE iframe) |

**Where the code is**

| Concern | Files |
|---|---|
| Domain (shared) | `libraries/shared/domain/CodeWorkspace/` — `Rid`, `Schema`, `Template`, `Preview`, `CI`, `API` |
| Resource, create, credentials | `applications/code-workspace/microservice/src/code-workspace.{service,repository,module}.ts`, `controllers/http.controller.ts` |
| Git hosting | `applications/code-workspace/microservice/src/services/git/` |
| Templates | `applications/code-workspace/microservice/src/templates/` |
| Session tokens | `IdentityService.mintUserToken` (`platform/kernel/services/Identity/`) |
| Sessions, IDE proxy | `applications/code-workspace/microservice/src/services/ide-session/` (`IDESessionService`, `IDEProxy`), `src/domain/ide-session.ts` (`IDESession`: key, secret, spec) |
| Checks | `applications/code-workspace/microservice/src/services/ci/` (`CIService`, `check-run/`: `RunCheckProcessor`) |
| Forge jobs | `applications/code-workspace/microservice/src/services/forge-job-runner/` (`@ForgeJobRunner('code-workspace')`: clone, `uv sync`, the transform in `quarry/python-transforms` — [forge-runtimes.md](../forge-runtimes.md)) |
| IDE image | `images/code-workspace-ide/` (Dockerfile, `bin/quarry-session-ide`, `bin/quarry-session-setup`) |
| Python library | `libraries/quarry-python/src/quarry/transforms/` (also baked into `quarry/python-transforms`, the image Forge jobs run) |
| VS Code extension | `applications/code-workspace/vscode-extension/` |
| Frontend | `frontend/src/apps/code-workspaces/`, `frontend/src/SDKs/CodeWorkspaceSDK/` |
