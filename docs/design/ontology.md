# Ontology

[Ontology Studio](../../platform/frontend/src/apps/ontology-studio) defines the types in a workspace.
Start with a dataset that has a tabular schema. Define the object type and map its properties, then add
link types and actions. Object indexing uses the [Code Workspaces](code-workspaces/README.md) and
[Forge](forge.md) execution paths, so the Kubernetes setup matters even when the backing data came from a file.

Five applications work with ontology objects. Their HTTP routes stay under `/api/ontology`.

- [Ontology Semantic](../../applications/ontology-semantic/microservice/src/ontology-semantic.service.ts)
  owns object, link and action type definitions in the `ontology` schema.
- [Ontology Kinetic](kinetics.md) executes actions and sends edits directly to Ontology Storage.
- [Holocron](holocron.md) drains queued edits into datasets, runs indexing pipelines and requests generation changes.
- [Ontology Storage](../../applications/ontology-storage/microservice/src/ontology-storage.service.ts)
  owns the edit queue, sequence counters, generations, leases, tables, loader logins and lookup indexes.
- [Ontology Query](ontology-query.md) searches readable objects, accepts read-only SQL and follows relationships
  through live generations on the tabular index.

## 1. Vocabulary

| Term | Meaning |
| --- | --- |
| Object type | A Library resource defining how to interpret a backing dataset |
| Object | An instance identified by an object type and primary key |
| Group | Objects of one type with static or query-backed membership |
| Property | A named field mapped to a dataset column |
| Link type | A bidirectional relationship with a name and cardinality on each side |
| Action type | Parameters and ordered effects that describe an allowed change |
| Generation | One physical index built for an object type |

[Ontology.Group](../../libraries/shared/domain/Ontology/Group.ts) describes static membership with object RIDs
and dynamic membership with a `Query.Scope`. Constellation owns canvas placement and keeps the existing
`groupRid` on saved nodes. The group schema itself carries no layout or paging state.

## 2. One ontology per deployment

The [object type service](../../applications/ontology-semantic/microservice/src/services/object-type/object-type.service.ts)
creates types in the default ontology. A type's Library location determines where it appears and which
grants it inherits. Its backing dataset is a separate resource.

## 3. Tables and API

The [ontology schema](../../platform/server/migrations/ontology) holds the ontology, types and the
association between action types and affected object types. [Holocron](holocron.md) owns the indexing
pipelines. Ontology Storage keeps pending edits, sequence counters and generation records in the
workspace database's `ontology_storage` schema. Indexed rows live on the separate tabular index server.

The [API](../../libraries/shared/domain/Ontology/api) exposes `object-types`, `link-types` and
`action-types` under `/api/ontology`. Object type metadata supports lightweight lists and batch reads.
Each type's `list` accepts `searchText`, filters, sorting, `offset` and `limit`, and always returns a page.
Reading everything is `getAll`, on the services only. Object types can be filtered by `backingDatasetRid`.
Action types accept `objectTypeRid` for the type they write.

Link and action type lists accept `includeObjectTypeMetas: true`. The response then includes
`objectTypes`, a record keyed by RID for the readable object types referenced by the returned page.
Links include their two endpoints. Actions include the types their effects write. If the caller
cannot read a type, its metadata is omitted and the link or action stays in the list.

Link type listings accept one optional `match`. Omit it to browse all readable link types.

| `match.type` | Fields | Meaning |
| --- | --- | --- |
| `endpoint` | `objectTypeRids` | Either endpoint belongs to the supplied types. |
| `directional` | `fromObjectTypeRids`, `toObjectTypeRids`, `direction` | Supply at least one side. Both constraints must hold in the same direction. |
| `backing` | `backingObjectTypeRids` | An object of one of these types stores the relationship. |

`forward` (the default) follows the declared From and To sides. `reverse` swaps them.
`both` accepts either orientation and returns each link type once, including self-links.

Use `ObjectType.getNeighbors` (`POST /api/ontology/object-types/neighbors`) to find neighbors of
`objectTypeRid` through readable link types. The optional `direction` defaults to `both`.
`forward` follows outgoing links and `reverse` follows incoming links. Use `searchText` to narrow the results.
All matching neighbors are returned once, ordered by name and RID, without pagination.
Quick Search checks live generations when it evaluates a filter.

For known RIDs, use `ObjectType.Meta.getMany` or `LinkType.getMany`. To read both in one transaction,
call `OntologySemanticService.getView` or `POST /api/ontology/view` with `objectTypeRids` and `linkTypeRids`.
The resulting `Ontology.View` contains object type metadata and link type definitions keyed by RID.
Each list selects its own resources. An empty list selects none. Missing, trashed and unreadable
resources are omitted.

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

### First-time initialization

Creation returns the saved definition with `initialization` set to `pending`. Holocron prepares the
pipeline asynchronously. A type becomes `initialized` when setup succeeds, before its first index build
necessarily completes. A later mapping change or failed build leaves this state alone.

A failed setup leaves the definition and RID in place. Ontology Studio shows the error and offers
**Retry initialization**. A writer can also call `POST /api/ontology/object-types/:rid/retry-initialization`.
The request returns 202 and the pending object type. Only a failed setup can be retried.

## 5. Link types

Both sides of a [link type](../../libraries/shared/domain/Ontology/LinkType.ts) name an object type,
a display name, an API name and a cardinality. A type can link to itself. The backing defines how to
find the related keys.

| Backing | Where the keys live |
| --- | --- |
| Foreign key | A property on one side holds the other side's primary key |
| Join dataset | A dataset holds one key column per side |
| Intermediary object | Another object type has two foreign-key properties and can carry additional properties |

The [link service](../../applications/ontology-semantic/microservice/src/services/link-type/link-type.service.ts)
resolves the participating types and any join dataset. Pending and failed types remain selectable
when defining a link. [Explore Around](ontology-query.md#9-explore-around) traverses foreign keys and
intermediary objects with compatible live mappings. Holocron does not yet index join datasets.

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
