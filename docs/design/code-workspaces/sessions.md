# Sessions

A **session** is one user's IDE on one workspace — the computer behind their open IDE. Since 2026-12-02 it's a
**Kubes environ** ([kubes.md](../kubes.md)), kept by the server's `IDESessionService`
(`applications/code-workspace/microservice/src/services/ide-session/`). Nothing about it is in Postgres: Kubernetes
keeps the environ, and the browser's path names the session.

| | |
|---|---|
| Identity | the environ's key, `ide-session:<workspace rid>:<user rid>` (`IDESession.getEnvironKey`) |
| Environ | `kubes-environ-<hash>`: a StatefulSet from `quarry/code-workspace-ide` at `QUARRY_IMAGE_TAG` (`Env.IDE_IMAGE`), its pod running `tini -- quarry-session-ide` (openvscode-server) |
| Volume | the environ's own, mounted at `/workspace`: the working copy (`/workspace/repo`), its venv and uv's cache survive sleeping |
| Secret | `<workspace uuid>-<user uuid>-<signature>` (`IDESession.getSecret`): the IDE's path `/s/<secret>/` and VS Code's connection token. The signature is an HMAC of the two RIDs with `QUARRY_INTERNAL_TOKEN`, so the same session always gets the same secret, and the IDE proxy reads whose session it is from the path alone (`IDESession.readSecret`) |
| Port | VS Code's 3000, exposed by a NodePort Service; the IDE proxy reaches it at `getAddress` |
| Resources | requests 0.5 CPU, 1 GB; limits 2 CPU, 4 GB (`IDESession.RESOURCES`) |

## Lifecycle

| From | Event | To |
|---|---|---|
| — | first open: the environ created, its pod ready once VS Code listens on 3000; setup | awake |
| awake | open again: setup re-runs with a fresh token; IDE proxy traffic keeps it awake | awake |
| awake | no activity for `CODE_WORKSPACE_SESSION_IDLE_MINUTES` (30): scaled to zero | asleep |
| asleep | next open: scaled to one, setup | awake |
| either | Restart (IDE menu): the pod replaced, volume retained for an unchanged specification | awake |

**Push local work before changing the IDE image tag or environment specification.** Ordinary idle
sleep preserves the working volume. On open and restart, [Kubes](../../../applications/kubes/microservice/src/services/environ/environ.service.ts)
compares the specification hash. A mismatch recreates the environment from an empty volume, which
discards unpushed work. Changing just the idle timeout does not recreate the volume. Permanently
purging a workspace removes its sessions and their volumes.

## Opening one

`POST /api/code-workspaces/:rid/session` → the IDE's URL. The page calls it through `CodeWorkspaceSDK.query.session(rid)`
once it has rendered; the iframe loads the URL.

1. `IDESessionService.open`: `@RequireUserPrincipal`, then `@SecurityGate('read')` on the workspace.
2. `kubes.environs.ensure(CODE_WORKSPACE, key, IDESession.getSpec(secret))`: created the first time, woken if asleep,
   made again if its spec changed (a new image).
3. The server waits until VS Code answers through the session's address (`http.get`, `agent: false`: a fresh
   connection each time, so a restarted pod isn't missed).
4. Setup, as an exec in the environ: `quarry-session-setup`, with a token minted for the user (12 hours), the git URL,
   the server's and the app's URLs, and the user's name and email, by env name. It writes `~/.gitconfig` (an
   Authorization header for the git URL) and `~/.quarry/session.json`; the first time it clones the workspace and
   makes the venv (`uv venv --system-site-packages`); every time, `uv sync`.
5. The answer: `{ url: <CODE_WORKSPACE_IDE_PROXY_URL>/s/<secret>/?tkn=<secret> }`.

A cold start includes pod scheduling, image availability, cloning and dependency setup.
A sleeping session reuses the working copy on its volume.

## Restarting one

`POST /api/code-workspaces/:rid/session/restart` returns the IDE URL.
[IDESessionService](../../../applications/code-workspace/microservice/src/services/ide-session/ide-session.service.ts)
ensures the environment matches the current specification, replaces the pod and runs setup again.
With the same specification, uncommitted changes remain on the working volume.

The page shows "Restarting your session" in place of the editor meanwhile, then loads the URL again.

## The credential

Everything in the session that calls Quarry acts **as the user**, with a token the server mints for it
(`IDESessionService.getSessionCredentials`: as a delegate of the user, the workspace must be live and readable; the
token is HS256 with `GOTRUE_JWT_SECRET`, `sub` the user, `quarry_via` the session, 12 hours). Git's and the
extension's copy is refreshed on every open; the [preview process](../../../applications/code-workspace/vscode-extension/src/features/DatasetTransformPreview/pipeline.ts) receives the session token. See
[authorization.md](authorization.md) for what the token can reach.

## Idle sleep

Kubes' idle sweep, every minute, scales to zero any environ unused for longer than its idle minutes. Activity is an
open, and **IDE proxy traffic from the browser**: the proxy calls `IDESessionService.touch` (at most once a minute per
session), which marks the environ active — so an open IDE tab keeps its session awake; a closed one lets it sleep.
