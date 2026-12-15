---
name: quarry-ontology-modeling
description: Model business entities in Quarry Ontology Studio. Create or edit object, link and action types, execute authorized actions, or verify indexation.
---

# Model entities and relationships

Start with `quarry_ontology_list_object_types`. Inspect the backing dataset schema and a few rows.
Choose a stable primary key and a useful title property. Property API names are camelCase and object
type API names are PascalCase. Map properties to exact column names. A preview alone cannot prove
primary key uniqueness.

Use the corresponding `quarry_ontology_get_object_type`, `quarry_ontology_get_link_type` or
`quarry_ontology_get_action_type` before replacing a type. Edit the returned `definition` and send
the entire definition plus its `rid` to the matching replace tool. Keep the other fields intact.
Reopen to check the saved definition and mapping health.

## Links and actions

For a foreign key, choose the side that stores the referencing property. If Order on side A has
`customerId` pointing to Customer on side B, set `foreignKey.side` to `a`. From each Order the
relationship leads to one Customer. The inverse can lead to many Orders. Verify the key types match.

An action definition maps parameter names to object properties. Saving it and executing it are
separate operations. For an authorized execution, supply object references as primary key strings.
An omitted optional parameter leaves its mapping untouched. Null clears a value. Keep the returned
edit receipts. A delete effect removes the selected object from the ontology while leaving its
backing row intact. Inspect all effects before execution, especially when an action changes several objects.

## Indexation

After creation, check `initialization` with `quarry_ontology_get_object_type`. Pending and failed types
can participate in link definitions. If setup failed, inspect `initializationError` and use
`quarry_ontology_retry_initialization` with the same RID to retry setup.

Creation and replacement can start indexing automatically. Call `quarry_ontology_get_indexation`
using the object type `rid`. If a build is already running, follow its build RID. Use
`quarry_ontology_start_indexation` when a refresh is needed. Check for an indexed status and compare
`liveVersion` to `latestVersion`. If a build fails, report its RID and the last live version.

The backing dataset contains the input rows. The merged dataset at `mergedDatasetRid` includes the
edits processed by that pipeline. Neither preview proves what an indexed object query would return.
Quarry currently exposes type relationships through MCP, without record-level object browsing.
