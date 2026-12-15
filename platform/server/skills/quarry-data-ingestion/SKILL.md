---
name: quarry-data-ingestion
description: Connect a source, inspect a live table or file prefix, configure a sync, and verify ingestion into a Quarry dataset. Use for imports and external refreshes.
---

# Load external data

1. Use `quarry_source_list` to find a source. If you know the connector, filter by its definition ID,
   for example `{"definitionId":"postgres"}`. Keep the filter when paging. Pass the source `rid`
   directly to source tools. `quarry_source_get` shows connector capabilities by path or RID.
2. If a new source is requested, match `quarry_source_list_definitions` to
   `quarry_keychain_list_credentials` by template. Pass the selected credential RID to
   `quarry_source_create`. Creation lets Data Connection use that credential. If none matches,
   ask the user to configure one in Keychain. Keep secrets out of the conversation.
3. Try `quarry_source_test`. For a database, use `quarry_source_list_tables` and
   `quarry_source_preview_table` to verify schema, name and a few representative values.
   For files, use `quarry_source_browse_files` with the narrowest relevant prefix.
4. Inspect `quarry_source_list_syncs` for the intended location and `outputDatasetRid`. Reuse a matching
   sync. Creating a sync also creates an empty output dataset, so avoid creating a second one just to refresh it.

For a new PostgreSQL sync, a typical `quarry_source_create_sync` request is

```json
{
    "rid": "<source RID>",
    "name": "Inbound shipments",
    "config": {
        "kind": "table",
        "schema": "public",
        "table": "shipments"
    },
    "output": {
        "parentRid": "<destination folder RID>",
        "name": "Shipments"
    }
}
```

When a refresh is requested, call `quarry_forge_start_build` with a manual target containing the
sync's output RID and `forceBuild: true`. External changes can be invisible to the freshness check.
Follow `build.rid` with `quarry_forge_get_build`. Verify the committed sequence and compare a sample
of the output to the source. Report what you compared and any differences.
