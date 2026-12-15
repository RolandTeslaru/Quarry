---
name: quarry-pipeline-debugging
description: Trace a missing, stale or incorrect Quarry output through lineage, recipes, CI and Forge jobs. Use for investigation before deciding whether to rerun anything.
---

# Diagnose an output

Anchor the report to an output path or RID, its current sequence and the expected result.
Check `quarry_gatekeeper_access` if visibility is unclear. A missing resource may be inaccessible.

1. Use `quarry_lineage_trace` upstream at depth one. Follow relevant edges and their `declaredByRid`.
   Inspect downstream edges separately for the impact of a proposed change.
2. Use `quarry_forge_get_recipe` and `quarry_forge_get_staleness` for the output dataset. A dataset
   with no current recipe may be maintained by uploads. A fresh source-backed dataset can still
   differ from an external system.
3. Inspect `quarry_forge_list_builds` and `quarry_forge_get_build`. Match jobs to recipe RIDs and
   output RIDs. A successful build with zero jobs produced no new data. A failed job and a build
   that selected no work call for different fixes.
4. For a transform recipe, compare the workspace CI commit and publication state with the published transform.
   For a sync, match the output RID to `quarry_source_list_syncs` and compare the configured
   location with a live sample. For an ontology index, compare its live and latest versions.
5. For incorrect data, compare explicit dataset sequences around the first bad result. Separate input changes,
   changed interpretation of a schema, and a change to the producing code.

Report the first discrepancy you can demonstrate. Include relevant sequences, job or build RIDs and
what remains unknown. A diagnostic request alone does not authorize running a build or editing data.
