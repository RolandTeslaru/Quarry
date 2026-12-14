# Creating a code workspace

The [workspace controller](../../../applications/code-workspace/microservice/src/controllers/http.controller.ts)
exposes `GET /api/code-workspaces/templates` and `POST /api/code-workspaces`. The
[service](../../../applications/code-workspace/microservice/src/code-workspace.service.ts) resolves the
template by ID, checks write access to the parent and prepares files and author information.

## Initial commit

The server renders the [Python project](../../../repository-templates/python-transforms), writes files
to a working directory and runs `uv lock`. It creates the bare Git repository under `QUARRY_GIT_ROOT`
and the initial commit with the member's author identity. Git and `uv` must be available to the server.
`QUARRY_UV_BIN` overrides the executable path. If creation includes an example input dataset,
the service renders the example transform with the selected input and output paths.

The service creates the Library resource and workspace row and queues checks for the initial head.
Git filesystem operations and the PostgreSQL writes have different lifetimes. Inspect the
[Git services](../../../applications/code-workspace/microservice/src/services/git) when diagnosing
repository creation, then the [check run](checks.md) for problems with the committed project.

## Opening the editor

`POST /api/code-workspaces/:rid/open` returns the resource and records the visit.
`POST /api/code-workspaces/:rid/session` opens the [IDE session](sessions.md). A working API and
a successful resource open do not establish that the cluster has the IDE image or can reach the Git server.
