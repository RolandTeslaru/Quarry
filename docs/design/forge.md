# Forge builds

Forge builds resources across applications. A caller names outputs, Forge finds the recipes that
produce them and plans work, and the owning applications supply the [job runners](forge-runtimes.md).
Use **Forge → Builds** to inspect a run and **Forge → Schedules** to automate builds.

## 1. Model

| Concept | Lifetime and identity |
| --- | --- |
| [Recipe](../../libraries/shared/domain/Forge/Recipe.ts) | Immutable description of a computation. A branch's current pointer for an output can move to a newer recipe. |
| [Build](../../libraries/shared/domain/Forge/Build.ts) | A request for resources and the fixed graph of recipes selected for that request |
| [Job](../../libraries/shared/domain/Forge/Job.ts) | One recipe in one build. Retries advance the attempt on the same job. |
| [Schedule](schedules.md) | A Library resource that starts builds from a time or dataset trigger |

A recipe can require datasets, credentials and sources. It declares an access action for each input,
a runtime configuration, compute requirements and one or more outputs. A dataset output describes
the write mode. An object type output represents its Holocron index. A multi-output transform runs
once even if several of its outputs are targets.

## 2. Components

| Producer | Publication | Execution |
| --- | --- | --- |
| Data Connection source | [Enabled syncs](../../applications/data-connection/microservice/src/services/publisher/publisher.service.ts) on `main` | A connector template with the sync's configuration |
| Code workspace | [Transforms](../../applications/code-workspace/microservice/src/services/publisher/publisher.service.ts) from a passing check on the pushed branch | The published Git commit and transform name |
| Object type | [Holocron generation recipe](../../applications/holocron/microservice/src/services/pipeline/pipeline.service.ts) | Load the merged dataset into a new index generation |

[Publication](../../applications/forge/microservice/src/services/recipe/recipe.repository.ts) replaces the
producer's current recipes on that branch. It updates dataset lineage and emits recipe changes.
Earlier builds retain their recipe RIDs. Publishing a recipe and starting a build are separate operations.

Holocron recipes include the object type definition and pipeline version at publication. The usual recipe
discovery rules apply to this snapshot, including the property mappings.

## 3. Storage

The [Forge schema](../../platform/server/migrations/forge) separates recipe history, inputs, outputs
and current pointers from builds, jobs, schedules and output locks. The locks prevent two active writers
from building the same output. A job's pinned inputs record which dataset sequences it actually used.

## 4. A build, end to end

[ForgeService.startBuild](../../applications/forge/microservice/src/forge.service.ts) currently accepts `main` as the
build branch. The request names a target and can supply ordered fallback branches for recipe lookup.

| Target | Which recipes enter consideration |
| --- | --- |
| `manual` | The recipes producing the targets, using existing inputs |
| `upstream` | Those recipes and their upstream producers |
| `connecting` | Recipes on paths from the specified input datasets to the targets. The starting inputs are read as they are. |

1. Check discovery on the targets, resolve recipes, construct the plan and check permissions on outputs
   and inputs. A cycle prevents planning.
2. Unless `forceBuild` is set, [staleness](../../applications/forge/microservice/src/services/staleness/staleness.service.ts)
   selects datasets never built by a job, computed with changed logic or reading a newer input than the
   previous job. Include their downstream dependents within the selected plan, then rebuild the graph.
3. [Initialize](../../applications/forge/microservice/src/repository/forge.repository.ts) the build, create
   one job per remaining recipe, lock outputs and enqueue roots in one transaction. An empty plan succeeds
   immediately. Ready jobs may run concurrently.
4. A successful job releases dependent jobs once all their parents have succeeded. On failure,
   `jobRetryCount` controls additional attempts. After retries, `cancel-descendants` stops dependent work
   and allows independent jobs to finish. `cancel-build` stops all unfinished jobs.

The [sync panel](../../platform/frontend/src/SDKs/DataConnectionSDK/ui/SyncPanel.tsx) forces a build
because changes in an external database have no dataset sequence yet. Holocron forces its two targets
because the index itself is outside dataset staleness tracking.

## 5. Running jobs

The server's [RunJobProcessor](../../applications/forge/microservice/src/services/run-job/run-job.processor.ts)
consumes `forge.run-job`. It claims a specific attempt, maintains its heartbeat, creates a Kubernetes Job
through Kubes and invokes the registered runner. `FORGE_JOB_SLOTS` sets concurrency per server.
The processor deletes the Kubernetes Job after execution. The silent-job sweep handles attempts whose
heartbeats have stopped.

## 6. The plan's graph

[Plan helpers](../../libraries/shared/domain/Forge/helpers.ts) derive edges from dataset inputs and the
recipes in the plan that write them. A recipe reading its own output does not wait on itself.
`roots` holds recipes with no parents in this plan. `children` maps every recipe to its direct dependents.
This graph is fixed for the build. [Library lineage](lineage.md) describes current dependencies.

## 7. Provenance

Claiming pins input versions and issues a token for the build starter restricted to the recipe's resources.
Dataset output transactions carry `forge-job` provenance with the build and job RIDs. From a committed
version, those RIDs lead back to the job, pinned inputs and original recipe.

## 8. Inspecting a build

The [HTTP API](../../applications/forge/microservice/src/controllers/http.controller.ts) supports creation,
listing, detail and cancellation under `/api/forge/builds`, plus staleness and current recipe lookups.
[Realtime](realtime.md) carries job transitions. When a scheduled run seems absent, inspect the schedule's
last firing first. A failed start, an empty successful build and a failed job are distinct outcomes.
