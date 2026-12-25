# Kinetics and action execution

An [action type](../../libraries/shared/domain/Ontology/ActionType) describes parameters and ordered
effects. [Ontology Studio](../../platform/frontend/src/apps/ontology-studio/routes/index.tsx) provides
the action list and execution dialog. The server accepts `POST /api/ontology/action-types/:rid/execute`
with the parameter values and returns the resulting edits.

## What an action can change

| [Effect](../../libraries/shared/domain/Ontology/ActionType/Effect.ts) | Behavior |
| --- | --- |
| `create` | Supply the new object's primary key and mapped properties |
| `modify` | Select an object by parameter and write the mapped properties |
| `create-or-modify` | Modify the selected object, or create one when the optional selection is empty |
| `delete` | Remove the selected object |

[Mappings](../../libraries/shared/domain/Ontology/ActionType/Mapping.ts) take a parameter, a fixed
value, the current user, the execution time or a generated key. Their permitted uses depend on property
type and effect. A generated UUID is for a string primary key on creation.

## Foreign-key parameters

When Semantic creates or replaces an action type, it follows each parameter mapping to the property
it writes. For a primitive parameter, it saves `foreignKey.objectTypeRid` if every use identifies the
same target through readable live links with compatible primary keys. Direct links and intermediary
object types supply keys. Join datasets have no foreign-key property on the object.

Execute Action restricts the object selector to that target. The submitted parameter keeps its primitive
type, so a Company selected for an Aircraft's `operatorId` submits its company ID. The metadata guides
the picker and does not enforce referential integrity on writes. Replacing the action recomputes it.
Existing actions retain their saved definitions until replaced.

## From submission to edits

[OntologyKineticService](../../applications/ontology-kinetic/microservice/src/ontology-kinetic.service.ts) reads
the action and affected object types through `OntologySemanticService` as the caller. It validates the submitted values and evaluates
effects in order. The caller needs visibility sufficient to read the definitions.

Effects on the same type and primary key combine into one edit. A modification after creation contributes
properties to that creation. Later modifications win for properties they both set. A delete supersedes
earlier changes to the object. Creating an object already written in the action or writing after its
deletion is refused.

## Persistence and refresh

Kinetic calls [Ontology Storage](../../applications/ontology-storage/microservice/src/ontology-storage.service.ts) directly through
`storage.editQueue.append` before `storage.generations.applyEdits`. These operations commit separately.
If the index write fails, the queue retains the edits for a later refresh.

During [indexation](holocron.md), the merge transform replays edits over the backing rows.
A modification leaves unmentioned properties intact. Explicit null clears a value. A delete removes
the object from the merged result even if the source row is still present. No action rewrites the
backing dataset.
