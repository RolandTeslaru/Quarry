# Check runs and publication

## 1. Push and branch heads

[GitService](../../../applications/code-workspace/microservice/src/services/git/git.service.ts) compares
branch heads around a push. [CIService](../../../applications/code-workspace/microservice/src/services/ci/ci.service.ts)
queues a check run for each moved head. A new push can supersede unfinished work on that branch.
Initial workspace creation also queues checks.

## 2. Check configuration

The server reads `quarry-ci.yml` from the commit using the [check parser](../../../applications/code-workspace/microservice/src/services/ci/check-config.ts).
The [configuration schema](../../../libraries/shared/domain/CodeWorkspace/CI/Check/index.ts) requires
one publication step at the end. Each step has either `run` or `uses` and a timeout of up to 30 minutes
(default 10). The [default file](../../../repository-templates/python-transforms/quarry-ci.yml) runs `uv sync --frozen`,
then `pytest -q`, then `uses: quarry/publish-transforms`. A missing or malformed file is a configuration
failure. Inspect the file at the pushed commit when it differs from the working copy.

## 3. Scheduling

| Status | Meaning |
| --- | --- |
| `waiting` | Another run occupies this workspace |
| `scheduled` | Selected for delivery on `code-workspace.run-check` |
| `running` | The processor has taken the run |
| `succeeded`, `failed`, `canceled` | Terminal states |

One run at a time is scheduled per workspace. Across workspaces, `CODE_WORKSPACE_CHECK_SLOTS` sets
the server processor's concurrency. The durable message ID is the check run RID.
[RunCheckProcessor](../../../applications/code-workspace/microservice/src/services/ci/check-run/run-check.processor.ts)
creates a Kubes job with the IDE image, checks out the commit, executes steps and reports their outcomes.
This is separate from the user's open session and from a Forge build.

## 4. Manifest

The publication step runs [Python discovery](../../../libraries/quarry-python/src/quarry/transforms/manifest.py).
The [shared schema](../../../libraries/shared/domain/CodeWorkspace/CI/Manifest.ts) validates the list of
transforms and rejects repeated output references. Each transform names inputs, outputs, credentials,
sources and compute requirements. The manifest contains references, not credential values.

## 5. Publishing

The [publisher](../../../applications/code-workspace/microservice/src/services/publisher/publisher.service.ts)
acts for the pusher. It resolves input references through Datasets and gets or creates output datasets.
It maps parameters to RIDs and publishes the recipe set for the workspace and branch.
A recipe records the exact commit and transform name. Outputs use snapshot transactions.
If publication fails, the check reports failure. A passing check does not itself run those transforms.

## 6. What Build waits for

The [extension](../../../applications/code-workspace/vscode-extension/src/features/build.ts) pushes HEAD
and follows the check for that commit and branch. It requests a manual Forge build of the selected
outputs once checks pass. The server currently accepts builds on `main`. A check can succeed on
another branch even though a build request for that branch is refused.

## 7. History and diagnosis

The Checks tab reads `GET /api/code-workspaces/:rid/check-runs` and the individual run by RID.
[Check steps](../../../libraries/shared/domain/CodeWorkspace/CI/Check/Run.ts) include status, timestamps,
exit code and a bounded log tail. [Realtime](../realtime.md) sends run updates on the workspace channel.
To investigate missing outputs, check the selected commit, then the publication step, then the
[build](../forge.md) for that output. Those are three separate records.
