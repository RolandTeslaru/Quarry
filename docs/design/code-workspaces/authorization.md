# Code Workspace authorization

The [workspace API](../../../applications/code-workspace/microservice/src/controllers/http.controller.ts)
uses a member's principal. [Gatekeeper](../gatekeeper.md) checks operations that have effects outside
the application database. The workspace, inputs, outputs and credentials have separate grants.

| Operation | Access and identity |
| --- | --- |
| Create a workspace | Write on its parent |
| Open or restart a session | Read on the workspace. The session belongs to that member and workspace. |
| Run a command or apply a patch through MCP | Write on the workspace. The command runs as the same IDE user in their existing environment. |
| Fetch or clone | [GitService](../../../applications/code-workspace/microservice/src/services/git/git.service.ts) checks read on the workspace |
| Push | Git receive-pack requires write. A successful push can queue checks as its pusher. |
| Inspect check runs | [CIService](../../../applications/code-workspace/microservice/src/services/ci/ci.service.ts) requires workspace read |
| Sample a dataset | Dataset read, audited by Datasets |
| Reveal a declared credential | Write on the credential, audited by Keychain |
| Build | Forge checks the plan and issues a token for the build starter restricted to the job's resources |

## Session boundary

The [session service](../../../applications/code-workspace/microservice/src/services/ide-session/ide-session.service.ts)
uses the workspace and user RIDs to key the environment. The [IDE proxy](ide-proxy.md) routes HTTP
and WebSocket traffic using a signed session path. Treat a session URL as sensitive. The editor uses
the user's session credentials for calls to Quarry. It does not get the main database connection.

The [MCP terminal](../mcp.md#editing-a-code-workspace) has the same access to files, credentials, running
processes and network as that IDE user. The checkout directory is a starting location. Shell commands
can operate outside it and can call APIs directly. The available MCP tool names do not restrict what
a shell can invoke.

## Publication and execution

A passing check publishes as the pusher. The build starter can be a different member.
[Publication](../../../applications/code-workspace/microservice/src/services/publisher/publisher.service.ts)
resolves references and creates missing output datasets. [Forge](../forge.md) checks access again when
building. A successful check alone cannot establish that a different member can run the transform.
