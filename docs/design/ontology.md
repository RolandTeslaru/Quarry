# Ontology

[Ontology Studio](../../platform/frontend/src/apps/ontology-studio) defines the types in a workspace.
Start with a dataset that has a tabular schema. Define the object type and map its properties, then add
link types and actions. Object indexing uses the [Code Workspaces](code-workspaces/README.md) and
[Forge](forge.md) execution paths, so the Kubernetes setup matters even when the backing data came from a file.

## 1. Vocabulary

| Term | Meaning |
| --- | --- |
| Object type | A Library resource defining how to interpret a backing dataset |
| Object | An instance identified by an object type and primary key |
| Property | A named field mapped to a dataset column |
| Link type | A bidirectional relationship with a name and cardinality on each side |
| Action type | Parameters and ordered effects that describe an allowed change |
| Generation | One physical index built for an object type |

## 2. One ontology per deployment

The [object type service](../../applications/ontology/microservice/src/services/object-type/object-type.service.ts)
creates types in the default ontology. A type's Library location determines where it appears and which
grants it inherits. Its backing dataset is a separate resource.

## 3. Tables and API

The [ontology schema](../../platform/server/migrations/ontology) holds the ontology, types and the
association between action types and affected object types. [Holocron](holocron.md) owns edit queues,
pipelines and index generations. Indexed rows live on the separate tabular index server.

The [API](../../libraries/shared/domain/Ontology/api) exposes `object-types`, `link-types` and
`action-types` under `/api/ontology`. Object type metadata supports lightweight lists and batch reads.
Inspect or start indexing at `/api/ontology/object-types/:rid/indexation`.

## 4. Object types and properties

An [object type](../../libraries/shared/domain/Ontology/ObjectType.ts) specifies its backing dataset,
primary key, title property, singular and plural display names, API name, appearance and properties.
A [property](../../libraries/shared/domain/Ontology/Property.ts) has its own API name and points to a
column. Renaming a display label is distinct from changing a source mapping.

The key must be a string, integer or long property. Other property types include double, decimal,
boolean, date and timestamp. Binary columns have no matching property type. Use the Properties panel
to edit mappings. Saving validates against the backing schema and updates the indexing pipeline when
the mapping used by the pipeline changes.

## 5. Link types

Both sides of a [link type](../../libraries/shared/domain/Ontology/LinkType.ts) name an object type,
a display name, an API name and a cardinality. A type can link to itself. The backing defines how to
find the related keys.

| Backing | Where the keys live |
| --- | --- |
| Foreign key | A property on one side holds the other side's primary key |
| Join dataset | A dataset holds one key column per side |
| Intermediary object | Another object type has two foreign-key properties and can carry additional properties |

The [link service](../../applications/ontology/microservice/src/services/link-type/link-type.service.ts)
resolves the participating types and any join dataset. Defining a link and interactively traversing
linked objects are separate capabilities.

## 6. Validation and mapping state

The [shared validation rules](../../libraries/shared/domain/Ontology/Validation.ts) check definitions
against their dependencies. Reads can return mapping health against the current schema. A column removed
by a new dataset version can therefore break an existing mapping. Inspect the backing dataset schema
and the type's mapping health separately from its indexing status.

## 7. Permissions, trash and lineage

Creating an object type requires access to the backing dataset and a writable destination.
The type declares a [lineage](lineage.md) edge from the backing dataset. Holocron's generation recipe
does not overwrite it. Link and action types have purge handlers. An object type still prevents
permanent purge of a subtree containing it. See [purge](purge.md).

## 8. Actions and exploration

Create actions in Ontology Studio and use the action menu to execute them. [Kinetics](kinetics.md)
produces edits, and [Holocron](holocron.md) combines edits with backing data.

[Object Explorer](../../platform/frontend/src/apps/object-explorer/components/ExplorationApp.tsx) and
[Constellation](../../platform/frontend/src/apps/constellation/components/ConstellationApp.tsx) support
creating and opening Library resources. Their current pages show the resource shell and details, with
a graph canvas in Constellation. Interactive object filtering and relationship traversal remain outside
those pages. [Search Around](search-around.md) is research.
