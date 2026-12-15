---
name: quarry-dataset-analysis
description: Inspect and compare Quarry dataset versions, answer questions about rows and schema changes, or examine raw files and media history.
---

# Read a reproducible snapshot

Pass the dataset `rid` directly to read tools. Use `quarry_dataset_get` to inspect the schema or
resolve a path. To compare snapshots, choose sequences from `quarry_dataset_list_versions`. Pass the
chosen `sequence` on every preview, file listing, file preview and statistics call. Omit it for latest.

- For tables, use `quarry_dataset_preview`. Choose exact names from the dataset schema, for example
  `"columns": ["country", "revenue"]`. Omit `columns` for all. Row values follow the returned
  `schema.columns` order. Long integers travel as strings. Convert numeric values before aggregating
  and preserve identifier strings.
  Keep the same columns and sequence and pass `nextOffset` as `offset`. Check `hasMore` before claiming
  a count or total. For large aggregations, prefer a transform to reading every row into context.
- A null row count means the rows have not been counted. `quarry_dataset_get_column_stats` scans the selected table
  for exact row and null counts and approximate distinct counts. Use it when that cost is justified.
- For a null schema, inspect `quarry_dataset_list_files`, then pass an exact logical path to
  `quarry_dataset_preview_file`. JSON previews can be truncated. The same path may hold different
  bytes at different sequences.
- For a media collection, use `quarry_mediaset_get`, `quarry_mediaset_list_versions`,
  `quarry_mediaset_list_items` and `quarry_mediaset_item_history`. Match item sequences to collection
  versions for commit times.

For writes, pass `rid` and omit `sequence` to target the current head. `quarry_dataset_upload` with snapshot
replaces the file set. Append requires a new path. Check the returned sequence and schema before
attempting schema detection. `quarry_dataset_detect_schema` suggests a schema and
`quarry_dataset_set_schema` changes the interpretation at the current head.
