# Lineage

Library owns the directed graph of dependencies. Lineage Explorer saves a selection and layout of
resources from that graph. A [build plan](forge.md) answers which jobs this build will run. A
[transaction's provenance](catalog.md) answers who or what wrote a specific version.

## 1. Vocabulary

An edge points from an upstream resource to a downstream resource. The declarer is the resource
responsible for that relationship. A branch selects which set of dependencies to read.

## 2. The table

[Library](../../platform/server/migrations/library) stores edges in `library.lineage_edge`.
The edge key is upstream RID, downstream RID and branch. Forge keeps its own `recipe_input` and
`recipe_output` rows for recipe history, permissions and planning.

## 3. Declaring

[Recipe publication](../../applications/forge/microservice/src/services/recipe/recipe.repository.ts)
replaces a producer's dataset edges on its branch. Each input dataset feeds each output dataset.
If a recipe has no dataset inputs, the producer feeds its output datasets directly. This gives
a sync its source-to-dataset edge.

Ontology declares a backing dataset's edge to the object type. Publishing a generation recipe with
only an object type output leaves that edge intact. A preview or read does not declare dependencies.

## 4. Reading

[LineageService](../../platform/kernel/services/Library/lineage.service.ts) walks upstream or downstream
from a starting resource. `getGraph` reads the edges among a specified set of nodes. The
[Library controller](../../platform/server/src/services/Library/controllers/http.controller.ts) exposes
`/api/resources/:rid/lineage/upstream`, `/downstream` on the same lineage path, and graph and branch
lookups under `/api/resources/lineage`.

## 5. Permissions

Resources and edges are read under the caller's access. Opening a saved exploration does not grant
access to the resources on its canvas. A hidden or inaccessible node can still have a saved position.

## 6. Staleness

The [legend](../../platform/frontend/src/SDKs/LineageExplorerSDK/ui/Legend/legends.ts) can distinguish
resource types or show staleness. Forge compares the current computation and dataset versions to the
job that produced the latest output. It distinguishes never built, logic changed, inputs changed and
stale upstream. A fresh result is relative to observed dataset versions. It cannot certify that an
external source has no new rows.

## 7. Trash and purge

Ordinary walks exclude trashed resources. The impact calculation can examine downstream dependencies
outside a subtree before removal. [Purge](purge.md) removes dependencies declared by a purged producer.
Existing references can keep a resource's Library tombstone alive.

## 8. Lineage Explorer

A [saved exploration](../../libraries/shared/domain/LineageExplorer/Exploration.ts) stores its branch,
node positions by RID, legend and edge style. The [service](../../applications/lineage-explorer/microservice/src/services/exploration/exploration.service.ts)
reads current resources and edges when opening it. On open and when adding nodes, the frontend requests
one `Ontology.View` for the object and link types on the canvas. The view supplies object type icons and
link endpoints. It stays in the open document and is never saved.

The [frontend](../../platform/frontend/src/SDKs/LineageExplorerSDK/actions) supports expanding in both
directions, changing the layout and saving. The API uses `POST /api/lineage-explorer/explorations/:rid/open`
to open and `PUT /api/lineage-explorer/explorations/:rid` to save.
