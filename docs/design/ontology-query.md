# Ontology Query

[OntologyQueryService](../../applications/ontology-query/microservice/src/ontology-query.service.ts) searches and queries
objects in the live generations managed by [Ontology Storage](../../applications/ontology-storage/microservice/src/).
Search and SQL use live tabular generations. Wayfinder reads the last published graph for each
connected component, subject to the caller's current access.

## 1. Public contract

Each method on `OntologyQueryService` takes the caller's principal and a typed request.

| Method | Input | Output |
| --- | --- | --- |
| `quickSearch(principal, request)` | Plain text, ordered filters, sort and page | Matching objects, readable live types and a continuation offset |
| `getFilterCounts(principal, request)` | Text and applied filters | Object counts before and after each step |
| `getFilterValues(principal, request)` | Text, preceding filters, property, value search and page | Distinct non-null values and a continuation offset |
| `query(principal, request)` | A read-only PostgreSQL statement and page | Typed columns, rows and a continuation offset |

**Only `query` accepts SQL.** For `quickSearch`, the server builds parameterized SQL from the request
and uses ParadeDB for text matching. All methods enforce the same access rules and read from the same
live object tables.

Server applications inject `OntologyQueryService` and reach graph operations through its
[`wayfinder`](#9-explore-around) service. The [Ontology domain](../../libraries/shared/domain/Ontology/index.ts)
owns the contracts. Each controller obtains the principal from the authenticated request and validates
the body with the matching schema.

[Ontology.Query](../../libraries/shared/domain/Ontology/Query/index.ts) owns the search and SQL contracts.
`Query.Scope` describes membership using text and an ordered list of `Query.Filter` values. Quick Search
adds `Query.Sort` and paging. `Query.SQL` describes a statement and its tabular result.
`Ontology.Wayfinder` uses the same property filters for traversal steps.

The [HTTP client](../../libraries/shared/domain/Ontology/api/object.ts) exposes search and SQL through
`Ontology.API.Object`. The [Ontology SDK](../../platform/frontend/src/SDKs/OntologySDK/queries.ts) provides
`quickSearch`, `getFilterCounts`, `getFilterValues` and `runSql` under `OntologySDK.query.object`.

| Route | Request | Response |
| --- | --- | --- |
| `POST /api/ontology/objects/quick-search` | `Ontology.Query.Quicksearch.Request` | `Ontology.Query.Quicksearch.Response` |
| `POST /api/ontology/objects/quick-search/filter-counts` | `Ontology.Query.Quicksearch.FilterCounts.Request` | `Ontology.Query.Quicksearch.FilterCounts.Response` |
| `POST /api/ontology/objects/quick-search/filter-values` | `Ontology.Query.Quicksearch.FilterValues.Request` | `Ontology.Query.Quicksearch.FilterValues.Response` |
| `POST /api/ontology/objects/query` | `Ontology.Query.SQL.Request` | `Ontology.Query.SQL.Response` |

## 2. Quick search

By default, search every readable object type with a live generation on `main`. Apply text and structured
conditions to the same population. An empty string leaves only the filters. An empty filter list searches
all eligible types.

### Request

The request below selects captains matching Bucharest. Each RID placeholder represents an
`Ontology.ObjectType.Rid`.

```json
{
    "text": "Bucharest",
    "filters": [
        {
            "type": "objectType",
            "rids": ["<Person RID>"]
        },
        {
            "type": "property",
            "objectTypeRid": "<Person RID>",
            "property": "jobTitle",
            "operator": "in",
            "values": ["Captain"]
        }
    ],
    "sort": {
        "by": "relevance"
    },
    "page": {
        "limit": 25,
        "offset": 0
    }
}
```

### Response

```json
{
    "items": [
        {
            "object": {
                "objectTypeRid": "<Person RID>",
                "primaryKey": "P-002"
            },
            "title": "Elena Ionescu",
            "properties": {
                "personId": "P-002",
                "fullName": "Elena Ionescu",
                "firstName": "Elena",
                "lastName": "Ionescu",
                "jobTitle": "Captain",
                "city": "Bucharest",
                "country": "Romania",
                "companyId": "C-001",
                "joinedYear": "2016"
            }
        }
    ],
    "objectTypeRids": ["<Person RID>", "<Aircraft RID>", "<Company RID>"],
    "nextOffset": null
}
```

### Results

Each item identifies one object by [Ontology.Object.Reference](../../libraries/shared/domain/Ontology/Object.ts).
Primary keys are text and unique within their object type. Return the title property as text and use the key
when it has no value. **`properties` contains the full row** keyed by property API name, including null values.
Both methods serialize PostgreSQL bigint and numeric values as strings to preserve precision.

`objectTypeRids` lists the readable types with a live generation, including types without matches.
A match on several properties contributes one object. Fetch one extra reference to determine
`nextOffset`. Only the requested page needs full rows. A page beyond the last match returns
`items: []` and `nextOffset: null`.

### Filters

An optional first step restricts object types by RID. Multiple RIDs in that step are alternatives.
Property steps require one object type. Each names its `objectTypeRid` and an `Ontology.Property.ApiName`.
Resolve the property and its value type before executing the query.

| Operator | Operands | Match |
| --- | --- | --- |
| `in` | Nonempty `values` of the property's type | Equal to any listed value |
| `contains` | Nonempty text `value` | Case-insensitive literal substring of a string property. `%` and `_` are ordinary characters. |
| `range` | `from`, `to` or both | Inclusive lower bound and exclusive upper bound for numbers and dates |
| `present` | None | Value is non-null |
| `missing` | None | Value is null |

A `linkedTo` filter keeps the current object when at least one relationship reaches an object matching
its required `targetScope`. An empty scope (`{}`) accepts every target. Omit `links` to follow all
compatible readable relationships, or supply a list of alternatives. Each entry has a `linkTypeRid`
and a `direction` from `Ontology.LinkType.Direction`. From the current object, `forward` follows
`from` to `to`, `reverse` follows `to` to `from`, and `both` (the default) allows either.

The Linked to picker loads all matching target types through `objectType.getNeighbors`. Once the
user selects targets, `linkType.list` pages links between the source and those targets in both
directions. Both columns use server-side `searchText`. Changing targets clears the link selection.

An optional `backingScope` restricts the intermediary on the very same connection. Only object-backed
links qualify when it is present. Both scopes accept text and nested filters. For example, a company
can require a director matching a name in `targetScope` and an active directorship in `backingScope`.
Only the outer search ranks and pages the results. The picker also uses `referencedBy` when it starts
from a foreign-key property and a list of conditions on the referencing objects.

Successive steps are combined with AND. PostgreSQL may
choose the most selective predicate first. For example, `country in [Romania, Austria]` followed by
`foundedYear >= 2010` keeps companies in either country founded in 2010 or later.

Filter counts are a separate read keyed by text and the ordered filters. Each entry in `steps`
gives the number of matching objects `before` and `after` applying that filter. The first step starts
with all readable live objects matching the text. Pagination and sort order have no effect on counts.

Filter values require a single readable live type. Pass only the filters preceding the property being
edited. The object search uses `text`. The picker's optional `search` matches a literal substring of the
property value, ignoring case. The server applies both before paging distinct non-null values in database
order. The picker follows `nextOffset` as the list scrolls and starts at the first page when the search changes.
Both filter operations resolve the live generations at read time, so concurrent edits can change
results between requests.

### Text matching

Treat `text` as literal text. Search the title, primary key and readable text properties without requiring a
property name. All terms must match the same object. Terms can occur in different properties and in any order.
For example, `elena ionescu` can match `firstName` and `lastName` separately.

The default allows a prefix on the final token and one character edit per token of at least four
characters. Shorter tokens must match exactly unless they are the final prefix. Compare identifiers as
opaque strings for exact matches. `vladimir ptin` should match Vladimir Putin and exclude Vladimir Ivanov.

### Sorting

| `sort.by` | Valid scope | Ordering |
| --- | --- | --- |
| `relevance` | Nonempty text | ParadeDB score descending, then search row ID ascending |
| `title` | All types | Title |
| `objectType` | All types | Object type name, then title |
| `property` | Single type | Named property in its native type, nulls last |

Default to relevance with text and ascending title otherwise. For the other sorts, `direction` is `asc`
or `desc`. A property sort also requires the property API name.

Each word must match. Exact terms also contribute their [BM25 score](https://www.paradedb.com/learn/search-concepts/bm25)
alongside fuzzy and prefix matches. A full title or key match has no guaranteed priority. The search
row ID breaks score ties consistently within an unchanged index. With no searchable words, Quick Search
compares the literal key or title and orders matches by title. Explicit sorts use the object type RID
and primary key to break ties.

For relevance, ParadeDB starts with a candidate limit of 64 or enough to cover the offset, page and one
extra result, whichever is larger. SQL checks readable types, live generations and all scope filters
before applying the page offset. When the candidate set is full but too few objects qualify, the
repository quadruples the limit in the same snapshot. Above 4,096 candidates it runs the full query
with the same ordering. Counts, filter values and nested scopes always use all matches.

## 3. Advanced query

`query` accepts one read-only PostgreSQL statement over logical object types. Relations use object type
API names and columns use property API names. Quote case-sensitive names as PostgreSQL identifiers.

```sql
SELECT
    c."companyName",
    count(*) AS "employeeCount"
FROM "Person" AS p
JOIN "Company" AS c ON c."companyId" = p."companyId"
WHERE p."country" = 'Romania'
GROUP BY c."companyName"
ORDER BY "employeeCount" DESC, c."companyName" ASC
```

The request carries `sql` and `page`. The response contains ordered `columns` with names and types,
`rows` as arrays in column order, and `nextOffset`. The example returns company names and counts.
Aggregated rows need no fabricated object identity. The SQL defines sorting. Require a deterministic
[`ORDER BY` for repeatable paging](https://www.postgresql.org/docs/17/queries-limit.html), preserve an explicit
SQL limit and apply the page to the query result. Fetch one extra row to establish whether another page exists.

For the aviation sample, the first two rows would be `["Aster Vale Air", "8"]` and
`["Cobalt Heron Cargo", "8"]`. With a page size of two, `nextOffset` is 2. The last page contains
`["Danube Finch Cargo", "8"]` and `nextOffset` is null.

### ParadeDB expressions

```sql
SELECT "fullName", pdb.score("personId") AS score
FROM "Person"
WHERE "fullName" &&& 'elena ionesu'::pdb.fuzzy(1)
ORDER BY score DESC, "personId"
```

This returns Elena Ionescu in the sample. Supported search operators include `&&&`, `|||`, `===` and
`@@@`. The allowed functions include `pdb.score`, `pdb.snippet`, `pdb.match`, `pdb.term`,
`pdb.fuzzy_term` and `pdb.phrase`. Cast a term or match expression with `::pdb.fuzzy(1)` for one edit.

### SQL scope

[Ontology Query](../../applications/ontology-query/microservice/src/query/select.ts) parses
one statement with libpg-query and reconstructs the supported syntax with bound values. The supported
subset covers projections, inner and left joins with ON conditions, predicates, DISTINCT, GROUP BY,
HAVING, aggregate functions, ordering, LIMIT and OFFSET. Subqueries, CTEs, writes, locking clauses,
catalog access and arbitrary functions are outside the contract. SQL input is limited to 32,768 characters.
Each statement runs as `wayfinder_reader` in a [read-only transaction](https://www.postgresql.org/docs/17/sql-set-transaction.html)
with a ten-second statement timeout. Only logical type and property names are accepted.

## 4. Pagination and consistency

Quick search, filter values and SQL use `page.limit` and `page.offset`. Defaults are 25 and 0, with a maximum of
100 rows per page. Apply ordering before pagination. Return `nextOffset = offset + items returned` if
another page exists, otherwise `null`.

Each request reads the current live generations. Counts and results must agree within one request.
A later request can see edits or newly promoted generations, so objects may move between pages.
Stable ordering guarantees repeatable pages while the underlying data is unchanged.

## 5. Execution and ownership

[OntologyQueryService](../../applications/ontology-query/microservice/src/ontology-query.service.ts)
resolves the caller's readable types through Ontology Semantic. Ontology Storage supplies the live
table and generation of each indexed type. For scopes that follow links, the service also resolves
the readable relationships.

[ScopeCompiler](../../applications/ontology-query/microservice/src/scope/compiler.ts) turns an
`Ontology.Query.Scope` into a parameterized SQL `SELECT`. Each row identifies an object by its type RID
and primary key. A caller can use that query as a subquery without executing a search or fetching IDs
into memory. A scope without text reads the typed tables. Full-text matches use the shared index and
must match both the readable type and its live generation.

The compiler uses the same predicates for nested target and backing scopes. GQL resolves the
[relationship paths](../../applications/ontology-query/microservice/src/scope/links.ts).
An `EXISTS` predicate tests both scopes on the same connection, so several qualifying links still
produce one matching object. Only the outer search requests relevance scores.

[ObjectRepository](../../applications/ontology-query/microservice/src/object.repository.ts) orders
and pages matching objects. Filter values project one property before taking distinct values.
Filter counts use the compiler's ordered predicates to count all prefixes in one statement.

[Advanced query](../../applications/ontology-query/microservice/src/query/select.ts) compiles
a user-supplied SELECT separately. Both paths execute through the read-only, repeatable-read
[object database](../../applications/ontology-query/microservice/src/object.database.ts).

While a replacement builds, full-text matches still reflect the previous generation. Object Explorer
and Constellation use Holocron's status to warn that results may be stale. A query that references a
property missing from the live table returns a conflict until reindexing completes. This includes
`SELECT *` and full-object reads. Queries using only existing columns can continue.

## 6. Shared ParadeDB index

[Migration 003](../../applications/ontology-storage/microservice/migrations/tabular_index/003_shared_search.sql)
creates `objects.search` and one ParadeDB index per tabular database. Each row has an internal identity
for ParadeDB and a unique (object type RID, generation, primary key) tuple. The generation tables remain
the source of typed properties, relationship keys and full rows.

The projection contains the primary key and all text properties. `search_text` concatenates them for
Quick Search, with nulls contributing no text. `fields` preserves their individual names for property
searches. Advanced SQL resolves the named property to a JSON field and maps `pdb.score` to the search
row's identity. Only aliases using search expressions need the projection join. The SQL contract still
exposes only object types and their properties.

After bulk loading the private table, the Forge pod populates search and installs a trigger in one
transaction. The trigger applies inserts, updates and deletes to the shared table, including catch-up
edits before promotion. ParadeDB maintains its existing index as those rows change. Promotion switches
the live generation number. Retired rows stop matching immediately. The Storage sweep deletes them
in the same transaction that drops their table. Aborts still remove their own tables and search rows
directly. A newer open generation is preserved.

The migration backfills existing completed tables and removes their individual search indexes.
Run it with indexing workers drained before serving queries with the new application version.
The migration skips open loaders. The database must have working
space for the projection and the migration holds write locks on the source tables until it commits.

- The [index definition](https://www.paradedb.com/docs/reference/indexing/create-index) stays stable when
  a generation adds or removes text properties. The projection reads the new table's columns.
- [Fuzzy search](https://www.paradedb.com/docs/reference/full-text/fuzzy) allows at most two character edits
  per token. Fuzzy prefix applies to every token in its operand. Build the final prefix separately.
- [Highlighting](https://www.paradedb.com/docs/reference/full-text/highlight) does not support fuzzy queries.
  The response contract makes no promise of matched text spans.
- [Stable ordering](https://www.paradedb.com/docs/reference/filtering-and-sorting/top-k) requires explicit
  tie breakers. Measure the effect of secondary sorts on the query plan.

## 7. Acceptance criteria

- In the aviation sample, `Bucharest` matches 12 objects. The Person and Captain steps narrow that to
  eight and one. The same filters with empty text return all 12 captains.
- A typo can match a name split across properties. Matching the first name alone is insufficient.
- With a page size of two, all 12 Bucharest matches appear exactly once across six pages on unchanged data.
- Removing access to a type removes its RID and rows from the next search.
- A response never mixes two generations of one type. A failed replacement leaves the old results available.
- The example SQL returns three grouped rows. A write or a reference to a physical table is rejected.

## 8. Deployment and measurements

The [index image](../../docker/ontology-index/Dockerfile) combines PostgreSQL 17, `pg_search` 0.28.0 and
[pgGraph 1.2.1](https://github.com/Evokoa/pgGraph/releases/tag/v1.2.1). Build the index image before
running migrations. The main database keeps its existing image. Provision a separate volume for a new index server and retain the original server until verified.
The [tabular migration](../../applications/ontology-storage/microservice/migrations/tabular_index/002_wayfinder.sql)
initializes the extension and read role. Migration 003 backfills the search projection on that same database.

[Migration 004](../../applications/ontology-storage/microservice/migrations/tabular_index/004_pggraph.sql)
installs the `graph` extension and its projection registry.
[Migration 005](../../applications/ontology-storage/microservice/migrations/tabular_index/005_graph_components.sql)
adds graph bindings by object type. Index existing object types through Holocron to populate
their bindings before using Wayfinder.
[Migration 006](../../applications/ontology-storage/microservice/migrations/tabular_index/006_generation_indexes.sql)
lets the Forge pod populate search and build its assigned graph using the generation login.

See the [layout measurements](ontology-query-measurements.md) for the comparison with a shared search table.


## 9. Explore Around

[Wayfinder](../../applications/ontology-query/microservice/src/services/wayfinder/wayfinder.service.ts)
is the graph module of Ontology Query. It follows link types readable by the caller. A foreign key maps
to one directed pgGraph edge. An object-backed link maps to two edges from its intermediary to the
endpoints. Wayfinder counts that pair as one logical hop and includes the intermediary on the returned
link. Starting at an intermediary requires both endpoint keys to resolve. Join datasets without a tabular link generation and incompatible mappings are reported in
`unavailable`. Neither contributes neighbors.

The [Wayfinder client](../../libraries/shared/domain/Ontology/api/wayfinder.ts) sends each request by
`POST` under `/api/ontology/objects/wayfinder/`. Traversals return links as references and a `partial`
flag. Neighbor discovery also supplies directions for the starting types and display metadata for
their targets. Neither operation loads full object instances.

A canvas uses `hydrateGraph` to resolve its saved references into [object summaries](../../libraries/shared/domain/Ontology/Object.ts).
The server checks the saved links against the live graph in the same index transaction.

| Method | Route suffix | Behavior |
| --- | --- | --- |
| `hydrateGraph` | `graph` | Resolve titles, recheck saved links and return graph directions and display metadata. |
| `getNeighbors` | `neighbors` | Follow readable relationships in both directions. |
| `getLinks` | `links` | Restrict destinations to the objects in `within`. |
| `getSharedNeighbors` | `shared-neighbors` | Find destinations reached from every distinct start, across relationships. |
| `getShortestPaths` | `shortest-paths` | Search breadth first between two objects, keeping the first parent per visited object. |
| `getPaths` | `paths` | Return matches for a chain of hops with filters on destinations and intermediaries. |

Constellation groups the returned links by relationship and counts distinct destinations per direction.
Neighbor and link traversals return up to 2,000 matches and flag incomplete results with `partial`.
For shared neighbors, PostgreSQL intersects destinations across all distinct starts before applying
that limit. Both starts and destinations are identified by object type and primary key.

The [shared planner](../../libraries/shared/domain/Ontology/Wayfinder.ts) uses directions and type RIDs to
expand alternatives, optional steps, skips and repeated sections. Constellation binds named values
such as `$city` and submits one path at a time. Each path gets its own read-only database snapshot.
Planning limits are 12 hops, 100 paths and 5,000 queued branches. Each shortest-path expansion or
planned path returns at most 2,000 matches. A partial response cannot establish that no path exists.

### Projection lifetime

[Holocron](holocron.md#graph-indexing) prepares the affected component inside the Forge generation job.
The [storage planner](../../applications/ontology-storage/microservice/src/services/tabular/projection.ts)
computes connected components of object **types** linked by compatible foreign keys. A type without
links forms its own component. An object-backed link connects both endpoints through its intermediary.
The identity covers generation tables, primary keys, registered fields and physical mappings.

A canvas containing disconnected types reads their projections separately within one snapshot. The
adapter selects each pgGraph graph in turn and merges the results under one response limit. The
canvas, current selection and caller do not participate in projection identity.

Wayfinder resolves the caller's readable types and links on each request. It uses only edges present
in the active projection and still defined by a readable link. During a generation build, reads continue
to use the previous projection. A refresh after publication reads the replacement. Individual row
edits still use pgGraph's sync triggers.

### Query execution

The [adapter](../../applications/ontology-query/microservice/src/services/wayfinder/pggraph.ts)
uses [Quarry GQL](../../libraries/gql/README.md) to compile an exact source lookup for each physical
hop. An example with shortened labels follows.

```gql
MATCH (n0:aircraft)-[:operator]->(n1:company)
WHERE id(n0) = $sourceId AND n1.city = $p1
RETURN n0, n1
LIMIT 2001
```

The adapter passes parameters as JSONB. PostgreSQL chains `graph.gql` calls with `LATERAL`, binding
each destination ID into the next match. This keeps planned paths in one database request. pgGraph
1.2.1 can scan a whole label for a named path or a list of starting IDs. Those plans exceeded the
extension's execution limits on the registry graph. The graph reader sets a 512 MiB per-query workspace
limit locally for visibility checks. The regular tabular read timeout still applies.

The extension's GQL profile lacks a shortest selector. Wayfinder expands one GQL frontier at a time
and keeps the first parent per object. Shared neighbors are the intersection of one-hop results.
PostgreSQL applies case-insensitive substring matching and typed non-string comparisons to hydrated
GQL values. Object and link properties are checked against the current readable definition.

Constellation saves and Wayfinder requests accept JSON bodies up to 5 MiB. Other APIs retain the
server's default body limit.

Constellation saves object placements, link references and named searches three seconds after the last
edit. Leaving the graph or hiding its tab flushes pending edits. Selection and viewport changes stay
local. The [SDK](../../platform/frontend/src/SDKs/ConstellationSDK/actions/index.ts) serializes writes
per graph and keeps a newer edit dirty when an earlier write finishes. Constellation reads titles from
Wayfinder when opening the graph. Loaded searches run with the current
caller's access. Selecting neighbors on the existing graph is a local operation.
