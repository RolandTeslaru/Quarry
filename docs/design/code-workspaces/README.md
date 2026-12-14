# Code Workspaces

A code workspace combines a server-hosted Git repository with a per-user VS Code environment in the
browser. Use [Python transforms](../transforms.md) to declare what a pipeline reads and writes.

| Operation | Code that runs | Result |
| --- | --- | --- |
| [Preview](preview.md) | Saved working copy in the IDE session | Sample results in the preview panel |
| [Checks](checks.md) | Pushed commit in a separate Kubernetes Job | Step reports and, on successful publication, Forge recipes |
| [Build](../forge.md) | Published commit in a Forge job | New versions for work that runs. Fresh targets can succeed with no jobs. |

## From a new repository to a build

1. [Create](creating.md) a workspace in a project. The server renders the template and commits the initial files.
2. Open the IDE. [Sessions](sessions.md) use a persistent volume for the working copy. A restart replaces
   the pod and retains the volume when the environment specification is unchanged. Push local changes
   before changing the IDE image tag. The bare repository lives separately on the server.
3. Edit a transform and preview it. A preview uses dataset samples and the session user's access.
4. Commit and push. The Checks tab shows progress. The server validates the manifest and registers
   recipes. Publishing a recipe can create an empty output dataset.
5. Build the transform on `main`. [Forge](../forge.md) selects the work and the
   [runtime](../forge-runtimes.md) reads pinned input versions and writes the outputs.

## Implementation map

- [Browser and container](client-and-server.md), [IDE proxy](ide-proxy.md) and [authorization](authorization.md)
- [Quarry extension](extension.md) and [workbench bridge](workbench-bridge.md)
- [App routes](../../../platform/frontend/src/apps/code-workspaces/routes) and [SDK](../../../platform/frontend/src/SDKs/CodeWorkspaceSDK)

The branch, pull request and settings routes currently show placeholders. Git branch checks and
recipe publication are distinct from the ability to run builds on a branch.
