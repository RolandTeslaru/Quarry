# @quarry/gql

Build a read-only GQL query from TypeScript and compile it to text and positional parameters.
The package has no runtime dependencies. It takes labels and property names at runtime, so the
same builder works across graph schemas.

## One query

```ts
import { gql } from "@quarry/gql"

const query = gql
    .match(path => path
        .node("person", "Person")
        .out("employment", "WORKS_AT")
        .node("company", "Company")
    )
    .where("person.name", "=", "John")
    .where("employment.active", "=", true)
    .return(["person", "company"])
    .limit(100)

const { text, parameters } = query.compile()
```

```gql
MATCH (person:Person)-[employment:WORKS_AT]->(company:Company)
WHERE person.name = $1 AND employment.active = $2
RETURN person, company
LIMIT 100
```

The parameters are `["John", true]`. Pass them separately to an execution adapter.
The builder has no connection or execution API. Its output targets GQL syntax.
Wayfinder supplies the [PostgreSQL adapter](../../applications/ontology-query/microservice/src/services/wayfinder/postgres.ts).

## Postgres

`compile("postgres", schema)` renders the same query as SQL over ordinary tables. Each label is a table
and each link is a foreign key column on its source, so it needs no graph index.

```ts
const schema: GQL.Schema = {
    nodes: {
        Person:  { table: '"public"."person"', key: "id" },
        Company: { table: '"public"."company"', key: "id" },
    },
    links: {
        WORKS_AT: { column: "companyId" },
    },
}

const query = gql.match(path => path.node("p", "Person").out(undefined, "WORKS_AT").node("c", "Company"))
    .where("c.name", "=", "Bolt")
    .return("p.name")

const { text, parameters } = query.compile("postgres", schema)
```

```sql
SELECT "p"."name" AS "name"
FROM "public"."person" "p"
JOIN "public"."company" "c" ON "p"."companyId" = "c"."id"
WHERE "c"."name" = $1
```

`table` is inserted as it is, so quote it. A third argument takes the parameters bound so far, for a query
embedded in a larger statement. A whole node is returned as `jsonb`, and `gql.fn.elementId` as text.

It covers `MATCH` over single links, predicates, `DISTINCT`, ordering and paging. Quantifiers, path searches
and modes, groups, `OPTIONAL MATCH`, `GROUP BY` and named parameters throw.

## Paths

```ts
const route = gql.path()
    .as("route")
    .anyShortest()
    .mode("acyclic")
    .node("a", "Person")
    .where("a.id", "=", "P1")
    .out("e", "KNOWS")
    .where("e.since", ">=", 2010)
    .quantify(1, 6)
    .node("b", "Person")
    .where("b.id", "=", "P2")

const result = gql.match(route).return("route").compile()
```

```gql
MATCH route = ANY SHORTEST ACYCLIC (a:Person WHERE a.id = $1)-[e:KNOWS WHERE e.since >= $2]->{1,6}(b:Person WHERE b.id = $3)
RETURN route
```

A path's `where()` belongs to the preceding node, edge or group. A query's `where()` belongs
to its latest `MATCH` or `OPTIONAL MATCH`. Repeated conditions combine with `AND`.

| Path method | Meaning |
| --- | --- |
| `.node("a", ["Person", "Company"])` | Either label |
| `.out("e", "OWNS")` | Outgoing directed edge |
| `.in("e", "OWNS")` | Incoming directed edge |
| `.undirected("e", "FRIEND")` | Undirected edge, `~[e:FRIEND]~` |
| `.anyDirection("e")` | Any edge orientation, `-[e]-` |
| `.quantify(2, 2)` | Exactly twice, `{2}` |
| `.quantify(0, 3)` | Zero through three times, `{0,3}` |
| `.quantify(0)`, `.quantify(1)`, `.quantify(2)` | Open upper bound, `*`, `+`, `{2,}` |
| `.mode(...)` | `walk`, `trail`, `simple` or `acyclic` |
| `.anyPath()`, `.allPaths()` | One path or every matching path |
| `.anyShortest()`, `.allShortest()`, `.shortest(k)` | One shortest, all tied shortest, or the first k shortest paths |

Use a finite upper bound when traversing cyclic data. To quantify a whole segment, pass it to
`group()`. Passing several paths to one group joins those alternatives with `|`.

```ts
const coOwners = gql.path()
    .node(undefined, "Person")
    .out(undefined, "OWNS")
    .node(undefined, "Company")
    .in(undefined, "OWNS")
    .node(undefined, "Person")

const network = gql
    .match(path => path.node("a").group(coOwners).quantify(1, 3).node("b"))
    .return(["a", "b"])
    .distinct()
```

## Building dynamically

Every builder method returns a new builder. Retain the result when using a loop.

```ts
import { GQL, gql } from "@quarry/gql"

function follow(label: string, steps: readonly string[]): GQL.Query {
    let path = gql.path().node("n0", label)

    for (const [index, relationship] of steps.entries())
        path = path.out(undefined, relationship).node(`n${index + 1}`)

    return gql.match(path).returnAll()
}
```

- A string on the left of a comparison is a variable or a `variable.property` reference.
  A string on the right is a bound value. Use `gql.ref("other", "id")` to compare two properties.
- Use `gql.compare`, `gql.and`, `gql.or`, `gql.not`, `gql.isNull` and `gql.isNotNull` for nested predicates.
- `gql.contains(left, right)` renders `CONTAINS`, which is Cypher's and not standard GQL. Use `gql.value(...)`
  where a bound value stands in for a property, as in `gql.fn.lower(gql.value(text))`.
- Use `gql.as(gql.fn.count("b"), "total")` in a projection, then `.groupBy("a")` and
  `.orderBy("total", "desc")`. Pagination uses `.offset(n)` and `.limit(n)`.
- Variables must be regular GQL identifiers. The compiler quotes labels, property names and
  result aliases when needed. Use `gql.ref("a", "display.name")` for a literal property containing a dot.
- `query.statement` exposes the typed query tree. `GQL.Compiler.compile(query.statement)` produces
  the same result as `query.compile()`. Bindings and parameter numbering are local to each compilation.

## Verification

Run from the repository root after installing workspaces.

```sh
npm run build --workspace=libraries/gql
npm run typecheck --workspace=libraries/gql
npm test --workspace=libraries/gql
```

The compiler checks path shape, quantifiers, identifiers and references. Property types,
label availability, traversal semantics and engine-specific restrictions belong to the target
database. The syntax reference is the [OpenGQL grammar](https://github.com/opengql/grammar),
including its reserved and pre-reserved keyword vocabulary.
