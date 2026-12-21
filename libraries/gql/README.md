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
Wayfinder supplies the [PostgreSQL adapter](../../applications/ontology-query/microservice/src/services/wayfinder/pggraph.ts).

## pgGraph

Use `compile("pggraph")` for the pgGraph read profile. This changes parameter names to `$p1`,
`$p2` and so on, and renders `gql.fn.elementId("n")` as `id(n)`. The adapter binds those values as
a JSONB object. Use `gql.parameter("sourceId")` for a named value supplied by the caller at execution
time. Generated parameter names are reserved.

```ts
const query = gql.match(path => path.node("a", "aircraft").out(undefined, "operator").node("b", "company"))
    .where(gql.fn.elementId("a"), "=", gql.parameter("sourceId"))
    .where(gql.inList(gql.fn.elementId("b"), ["C-1", "C-2"]))
    .return(["a", "b"])

const { text, parameters } = query.compile("pggraph")
```

The compiler only adapts syntax. The [pgGraph profile](https://github.com/Evokoa/pgGraph/blob/v1.2.1/docs/user_guide/querying.mdx)
determines which queries the extension can execute.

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
