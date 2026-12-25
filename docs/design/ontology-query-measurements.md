# Ontology Query search measurements

On the 32-type fixture, a single shared index returned a misspelled name in **2.08 ms**. Searching
independent indexes took **15.58 ms**. A structured filter restricted to one type was slightly faster
with an independent index. These are PostgreSQL timings for the layout comparison.

[Ontology Query](ontology-query.md#6-shared-paradedb-index) now uses one search table. These historical layout
measurements isolate the search index. They exclude the current projection, live-generation scoping,
property filters on typed tables and the lookup of full rows for the returned page.

## Live index migration

PostgreSQL 17 with pg_search 0.28.0 held 12,246 objects across the nine aviation and European Parliament
types. The independent search indexes occupied 28.29 MiB. The new shared search relation occupied
13.55 MiB immediately after migration, including 4.47 MiB for ParadeDB, 6.51 MiB for the table and
2.58 MiB for the B-trees. Both layouts also retain the same typed generation tables and lookup indexes.
These are allocated disk sizes. They exclude WAL and temporary space during a rebuild.

The backfill matched the former concatenation for every object. An execution plan for `roberta metsloa`
showed a single ParadeDB scan for the matches used by the counts and result page. Later edits and
retirements can change allocated space as segments are merged and old rows are vacuumed.

## Index layout

Run [layouts.sql](../../applications/ontology-query/microservice/benchmark/layouts.sql) with
`psql -X -v ON_ERROR_STOP=1 -d <isolated database> -f applications/ontology-query/microservice/benchmark/layouts.sql`.
The script uses its own schema in a transaction and rolls it back. The target needs the `pg_search` extension.

- PostgreSQL 17.12 and pg_search 0.28.0 on Overlord, with 3 vCPUs and 3 GiB available to the container.
- 8,192 generated rows per type. Both layouts contain the same id, kind, title, city and detail fields.
- One warm-up followed by 15 measured executions of each query. The script compares the actual results
  before measuring. Times include planning and execution from EXPLAIN ANALYZE. JIT and parallel gather
  were disabled. Shared ran before separate. These are small, warm samples.
- The typo and prefix queries return the first 25 rows ordered by title, kind and id. The scoped
  query limits the search to one type and city. Counts group matches by type. The benchmark isolates
  table layout. It omits network time, authorization, generation resolution and the full relevance expression.

| Types | Rows | Operation | Separate median / p95 (ms) | Shared median / p95 (ms) |
| ---: | ---: | --- | ---: | ---: |
| 1 | 8,192 | Name with typo | 0.56 / 0.60 | 0.56 / 0.58 |
| 8 | 65,536 | Name with typo | 3.86 / 3.96 | 0.91 / 0.93 |
| 32 | 262,144 | Name with typo | 15.58 / 18.92 | 2.08 / 2.45 |
| 32 | 262,144 | Prefix | 43.61 / 56.83 | 25.52 / 32.86 |
| 32 | 262,144 | One type and city | 1.36 / 1.50 | 1.51 / 1.66 |
| 32 | 262,144 | Counts by type | 45.33 / 58.50 | 6.71 / 9.24 |

At 32 types, planning the typo search alone took a median 9.08 ms across separate tables and 0.40 ms
on the shared table. Building the separate indexes took 1.61 seconds and 103 MB of index space.
Building the shared index took 1.34 seconds and 13 MB. This excludes the heap and any cost of maintaining
a shared projection. The synthetic rows have repeated names, so these sizes will vary with real data.

A second run used committed tables and one writer changing the indexed detail column in both layouts
in the same transaction. The writer completed 96 transactions over 12 seconds. The median typo search
was 15.25 ms separate and 2.21 ms shared during that run, versus 15.54 and 2.20 ms before it.
The test did not simulate a sustained production write workload.

## Service measurements

These calls went through the Nest service from the Mac to Overlord against the aviation example
(3 live types, 144 objects). The times include the permission-scoped metadata reads, generation locks,
query execution and response parsing, excluding HTTP. One warm-up and 11 timed calls per operation.

| Operation | Median (ms) | Observed range (ms) |
| --- | ---: | ---: |
| Browse two objects | 202 | 139–273 |
| Bucharest, first two objects and counts | 212 | 149–306 |
| `elena ionesu` | 256 | 173–301 |
| Bucharest, Person, Captain and job title distribution | 227 | 174–314 |
| SQL join and employee counts | 187 | 152–264 |

The database-only comparison cannot predict interactive latency. A trace showed repeated remote round
trips for permission scopes and recipe reads. The service now retrieves pinned job configurations in
one batch. Measure again with the API and databases co-located before changing the storage model.
