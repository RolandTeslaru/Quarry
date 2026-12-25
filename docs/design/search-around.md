# Search Around: research

_Research, 2026-12-07. What Palantir's Search Around does, how fast it is, what could express it, and what we'd build
in **Constellation** using ProximaDB. The graph searches described here are proposals._

Constellation implements [Explore Around](ontology-query.md#9-explore-around) through Wayfinder on the live
PostgreSQL generations. The ProximaDB proposal below remains research.

## 1. Why

Quarry's first audience is the **OSINT community**. The platform's backbone (Catalog, Forge, transforms, Ontology,
Holocron) exists, but an investigator can't yet look at objects or the links between them. Two apps close that gap:

| App | Like | Runs on | Saves |
| --- | --- | --- | --- |
| **Object Explorer** | Gotham's Object Explorer: a filter path with counts per step, property histograms | Postgres (Holocron's tabular index) | an **object exploration** |
| **Constellation** | Foundry's Vertex, Gotham's Graph: a canvas of objects and links | ProximaDB | a **constellation** |

Search Around is the heart of the second one.

## 2. What Palantir's Search Around does

### 2.1 Kinds

From [Explore object relationships](https://www.palantir.com/docs/foundry/vertex/explore-object-relationships):

| Kind | What it is |
| --- | --- |
| Ontology Search Around | follow one link type from the selected objects; offered automatically for every link type |
| Search Around function | code (TypeScript) that takes objects and returns a graph; for connections that aren't a direct link |
| Saved Search Around | a multi-step search built in a panel, saved as a resource, reused in graphs and templates |
| Built-in options | **All linked objects**; **Shortest path** (exactly two objects selected); **Links to objects on graph** |

For a link backed by an object (an intermediary object type), the menu hides the backing object and draws it as the
edge between the two ends ("link via", [Configure link merging](https://www.palantir.com/docs/foundry/vertex/link-merging)).

### 2.2 Search Around V2

V2 is the latest (generally available November 2026, [announcement](https://www.palantir.com/docs/foundry/announcements/2026-11));
there is no V3. The main page: [Saved Search Around V2](https://www.palantir.com/docs/foundry/vertex/saved-search-around-v2/).

| Feature | |
| --- | --- |
| Starts | objects of different types at once |
| Steps | several object types per step, or **Any Object Type**; which link types and directions to follow |
| Filters | on objects and on object-backed links, at any step |
| **Step loop** | repeat one step N times (needs a self-link or Any Object Type): Person → *knows* → Person, 1 to 3 times |
| **Section loop** | repeat a group of steps; the last must link back to the first: (Airport → Flight → Airport) repeated |
| **Skip loop** | an extra route that jumps past steps: a direct flight beside the one-stop trips |
| Parameters | filter values set when it runs, without rebuilding it |
| Saving | a resource, reused in graphs and templates, shippable through Marketplace |

Images are Palantir's, embedded from their docs page; local copies are in
`~/Desktop/Palantir Foundry Gallery/Vertex Search Around V2 (docs)/`, numbered in page order.

**The panel.** Opened from a relation's Open button or the Search Around tab: a START block (the selected objects,
counted by type), then link pills and step cards down to the END flag.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_open_relation.png" width="350" alt="The Search Around menu with Open on a relation row">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_panel.png" width="300" alt="The panel: two airports at START, one link type, a Runway step at END">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_start_end_blocks.png" width="500" alt="START with one airport, an Any link, an Any Object Type step repeating up to 10 times at END">

**Adding steps.** Add step below, or Add section below.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_add_menu.png" width="250" alt="The Add menu">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_steps.png" width="400" alt="A Runway step, an Any link, an Any Object Type step marked END">

**The link pill.** Each link type with its direction: Any, Forward or Reverse.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_link_types.png" width="500" alt="The link types popover: Airport to Runway, Forward">

**Filters.** On each object type in a card; on an object-backed link, on its backing object.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_filters.png" width="450" alt="A Runway step filtered to lengths between 3000 and 7000">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_link_object_filter.png" width="450" alt="An object-backed Route link filtered to distances between 1000 and 2000">

**Intersection objects.** A step restricted to specific objects.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_intersection_objects.png" width="450" alt="A Runway step restricted to five runways">

**Repeat and skip.** A step's repeat (maximum visits, looping link types, display as section); a section's repeat; a
skip line drawn from one block to a later one.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_repeat_step.png" width="400" alt="The repeat popover: maximum visits 4, looping link types, display as section">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_repeat_section.png" width="300" alt="A section repeating up to 5 times: Flight, then Airport">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_skip_loop.gif" width="450" alt="Drawing a skip line from START to END">

**Parameters, saving.**

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_parameters_add.png" width="500" alt="The Parameters section with Add parameter">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_parameters_edit.png" width="450" alt="Editing a parameter: name, description, default, required">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_parameter_filter.png" width="450" alt="An Airport filter using the AirportCode parameter">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_save_dialog.png" width="550" alt="Saving: starting object types, file name, location">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_new_menu.png" width="400" alt="Create or load a Search Around">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_migration_warning.png" width="450" alt="A Search Around migrated from V1, to verify before saving">

### 2.3 Planning, then execution

**Path planning** turns the search into a list of concrete **query paths**, each a fixed chain of object and link
types. It reads types only, never objects. "Stage Query" shows the list before anything runs.

Example: "Airport → (Flight → Airport) repeated 1 to 3 times" plans three paths, one per number of flights.

Flight is an object here, not a link: Airport has *departing flights* (from `flight.origin`), and Flight has
*arriving at* (from `flight.destination`). With

| Flight | From | To |
| --- | --- | --- |
| UA100 | SFO | ORD |
| UA200 | ORD | BOS |
| UA300 | SFO | DEN |

starting at SFO, ending at BOS, at most 2 legs, the result is SFO → UA100 → ORD → UA200 → BOS.

The connecting-flights search, planned into five paths (one to five flights), and the warning when planning hits its
limit:

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_example.png" width="500" alt="The connecting-flights search: a 5x section of Flight and Airport (not SFO), END at JFK, a skip from Flight to END">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_query_paths.png" width="600" alt="Query paths: 5 of 5 selected">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_query_plan_warning.png" width="500" alt="Warning: maximum number of query paths exceeded">

**Path execution** runs the paths one at a time, each in three stages:

1. **Search forward** from the starts, one step at a time, recording every connection explored.
2. **Prune backward** from the last step, dropping what led nowhere. UA300 and DEN go: DEN has no flight to BOS.
   This is why a filter on step 4 can narrow step 2.
3. **Connect links**: only the links on surviving paths are added to the graph.

Each path's results appear as it finishes; a run can be paused, resumed or restarted.

<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_how_it_works.gif" width="600" alt="Searching forward, pruning backward, connecting links">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_example_paused.png" width="600" alt="Paused at 3 of 5 paths; path 3 hovered, step by step">
<img src="https://www.palantir.com/docs/resources/foundry/vertex/saved_search_around_v2_results.png" width="700" alt="The result: SFO to JFK through Denver or Albuquerque, then Atlanta">

**Why plan at all:** their object storage has one primitive, "from this object set, follow one link type". Loops,
Any Object Type and alternate routes must be unrolled into fixed chains of that primitive.

### 2.4 Limits

Defaults from the V2 page; most give partial results with a warning, not an error.

| Limit | Default |
| --- | --- |
| Steps / loops in a search | 100 each (planning fails) |
| Search depth | 50 hops |
| Object types explored across all steps | 10,000 |
| Query paths per starting object type | 500 (the shortest kept) |
| Objects returned by a step | 50,000 |
| Objects whose links are loaded in a step | 50,000 |
| Links loaded in a step | 1,000,000 |

### 2.5 How long it takes

Palantir publishes **no latency figures**, and no timing reports were found on their forum. What is published:

| Source | Says |
| --- | --- |
| [OSS limitations](https://www.palantir.com/docs/foundry/ontologies/oss-limitations) | up to **100,000** objects run in memory; above that, or past 25 pages from storage, it **falls back to Spark** ("slower, higher latency"); at most **10 million** objects per Search Around, 30 million per query |
| [Functions, object sets](https://www.palantir.com/docs/foundry/functions/api-object-sets) | at most **3** Search Arounds chained in one function, "for performance reasons" |
| [Query compute](https://www.palantir.com/docs/foundry/ontologies/query-compute-usage) | at least **5 compute-seconds** per Search Around query; implemented as a left-semi join |
| [Community answer](https://community.palantir.com/t/recommended-workarounds-when-object-set-size-exceeds-the-search-around-limit/749) | for large sets: add filters, materialise with a Spark build, or union smaller searches |

Inferred, not published: V2's staged plan, per-path progress and pause exist because a run takes seconds; a fallback
to Spark takes longer.

### 2.6 Name and patent

- **"Search Around" is Palantir's registered trademark** (registrations 5237470, 5329912, 5211927,
  [uspto.report](https://uspto.report/company/Palantir-Technologies-Inc)). We don't use the name.
- **Patent US 9,031,981, "Search around visual queries"** (filed 2013, granted 2015,
  [Google Patents](https://patents.google.com/patent/US20140074888A1/en)): a query template searching data objects
  for a pattern. A different name doesn't avoid a patent. US patents usually run 20 years from filing (about 2033).
  **A patent lawyer should read its claims before Quarry is sold.**

## 3. Does anyone else do this?

From product knowledge, not a fresh check:

| Product | Has | Against SA V2 |
| --- | --- | --- |
| Neo4j Bloom / Explore | "search phrases": saved, parameterised searches | closest in spirit, but a developer writes each in Cypher |
| TigerGraph GraphStudio | visual pattern search on a canvas, variable-length edges | close in power; a database tool, not an analyst app |
| i2 Analyst's Notebook / i2 Analyze | Expand with conditions, Find Path, Find Connecting Network | the law-enforcement standard; no loops, no staged plan |
| Linkurious | Expand with filters, query templates | developers write the templates |
| Siren Investigate | set-to-set pivots across Elasticsearch indices | one hop at a time |
| Maltego | transforms and Machines (chains of transforms) | enrichment from outside; weak at searching what's collected |
| Quantexa | entity resolution, generated networks | not ad hoc search |

Nobody combines a no-code builder, ontology awareness (real link types, object-backed links), loops and skips, and a
plan you can inspect and save. OSINT tools are either collection or enrichment; none asks a multi-hop question of
everything already gathered. Constellation can offer both halves: Search Around's power over collected objects, and
Maltego-style transforms as Search Around functions.

## 4. Could GQL express it?

GQL (ISO/IEC 39075, 2024) expresses all of Search Around's walking:

| Search Around | GQL |
| --- | --- |
| start from selected objects | `MATCH (p:Person) WHERE element_id(p) IN $selected` |
| follow a link type, with direction | `(p)-[:USER_OF]->(v)`, `<-[…]-`, `-[…]-` |
| several types per step, any type | label expressions `(x:Person\|Organization)`, `(x)` |
| filters on objects / object-backed links | `WHERE` on the node / on the edge |
| repeat steps | quantified paths: `-[:KNOWS]->{1,3}`, `((a)-[:X]->(m)-[:Y]->(b)){1,5}` |
| alternate paths | path union `\|` |
| shortest path | `ANY SHORTEST`, `ALL SHORTEST`, `SHORTEST k` |
| no loops back | path modes `TRAIL`, `ACYCLIC`, `SIMPLE` |
| parameters, counts, limits | `$param`, aggregates and `GROUP BY`, `LIMIT` |

Outside it: Search Around functions (they call code, not stored data) and full-text search (vendor extensions).

GQL text isn't the engine, though:

- **Nothing runs it over our data.** Postgres committed SQL/PGQ (`GRAPH_TABLE … MATCH`) for version 19, then reverted
  it before the November 2026 release ([commitfest](https://commitfest.postgresql.org/patch/4904/),
  [why](https://imasters.com/banco-de-dados/postgresql-attempts-graphs-with-sql-pgq-and-reverts-implementation-before-v19)).
  The earliest return is Postgres 20 (late 2027), and its betas had only fixed-length patterns. DuckPGQ (SQL/PGQ on
  DuckDB) timed out on 3-hop queries in our own benchmark (§5.3).
- **The UI builds steps, not text.** Cards and step panels need a structured definition to render, count and edit.

So: a structured search definition (JSON, zod) whose meaning is GQL's path patterns, using GQL's vocabulary (label
expression, quantifier, path mode). A GQL console later would only be a parser into the same definition.

## 5. ProximaDB

ProximaDB (`~/Desktop/RustProximaDB`, being ported to C++ in `~/Desktop/ProximaDB`) is the graph index for Quarry's
objects and links.

### 5.1 How it works

- **Links:** per link type, two packed tables (forward and backward), each three `u32` arrays (row starts, target
  positions, link ids): about 18 bytes per link. Nodes are laid out in breadth-first order at every load and rebuild
  (walks 15–25% faster).
- **Properties:** only those searches filter on, as columns (1- or 2-byte codes for strings, arrays for numbers,
  bitsets for booleans). A condition becomes a bitset before the walk, SIMD-compared; during the walk each check is
  one bit read.
- **Walks** (`src/query/walk.rs`): `reach`, breadth-first and direction-optimising (push or pull, Beamer's rule), on
  all cores, exact counts; `path_length`, from both ends; `neighbourhood` (`subgraph.rs`), the drawing: one parent
  link per node, single-threaded, at most 50 visits per match returned.
- **Edits:** packed arrays never change; edits sit beside them, tagged with Quarry's action sequence. One writer
  publishes each action atomically; a search reads the state as of its start and never waits. Past 5% edits, a
  background rebuild swaps in with a pause well under a millisecond.
- **Interfaces:** a Cypher subset (`POST /cypher`), the JSON walk `POST /reach` (takes a list of starts), `POST /path`,
  `POST /actions`.

### 5.2 Its benchmarks

7.3M nodes, 45M links, Docker limited to 6 CPUs, engine time, medians:

| Question | ms |
| --- | --- |
| everyone within 5 hops of a hub | 50 |
| 4 hops, only through active users | 11–16 |
| 4 hops, then filter the end | 24–31 |
| shortest path, up to 6 hops | 0.09 |
| a 1,000-link chain | 0.4–0.5 |

Memory: 1.4 GB packed. Load: 14 s. Throughput: 166 filtered walks/s (each walk already uses every core),
8,400 shortest paths/s.

### 5.3 Against other engines

From `~/Desktop/RustProximaDB/research/` (2026-11-20 to 22): the same seeded social graph (0.46M nodes, 2.8M links),
every answer checked against a reference.

| Question | Postgres 17 | Memgraph | FalkorDB | Kùzu | ProximaDB |
| --- | --- | --- | --- | --- | --- |
| 1 hop | 0.14 | 0.20 | 0.12 | – | – |
| within 4 hops, only through active users | 1,220–1,596 | 147–180 | timed out | 0/200 correct | 1.8–2.1 |
| within 4 hops, filter the end | 553–642 | 128–153 | 22–26 | 22–28 | 1.7–2.5 |
| 1,000-link chain, A to B | 33 | 836 | 1.0 (v6) | 710 | 0.04 (at 7.3M nodes, in process) |

- Reads during writes: ProximaDB's 4-hop reads go from 25 to 28 ms at 10,000 actions/s; FalkorDB's went from about
  2 ms to 18–41 ms at 10 writes/s.
- Full breadth-first search from a hub at 7.3M nodes: 38 ms on 12 threads, against 88 ms for GAP, the academic
  reference; on one thread GAP is faster (144 against 186 ms).
- DuckPGQ timed out on 3-hop queries.
- Handing reached nodes back to Postgres to filter cost 90–110 ms for 120,000 ids: filters belong in the graph.

### 5.4 What the numbers don't show

1. **They count; they don't draw.** Every Docker benchmark returns `count(b)` (shortest path aside). Constellation
   uses `neighbourhood`, which hasn't been measured. Measure `RETURN b LIMIT 1000` first.
2. **A narrower question.** Each node counts once, at its shortest distance (`*2..3` won't match a node also 1 hop
   away). Engines that enumerate routes do more work; FalkorDB timed out that way.
3. **The additions below cost something:** a state machine visits a node once per state; drawing every supporting
   link is a second pass.
4. **Synthetic data.** OSINT graphs have many types, stars around one person, and huge shared nodes (`gmail.com`, a
   big city, a common IP). An OSINT-shaped dataset would make the numbers believable.
5. **Untuned competitors**, an incomplete Neo4j run, no TigerGraph.

### 5.5 What it can do for SA V2 today

| SA V2 | ProximaDB (Rust) |
| --- | --- |
| follow a link type, with direction | yes |
| several link types, or any | yes: `[:A\|B]`, `[r]` |
| start from a set | yes, through `POST /reach` (Cypher: one key, or a label and a filter) |
| repeat one step | yes: `*1..4` |
| filter the way there | yes, for the whole walk, not per step |
| filter the end | yes |
| shortest path | yes, between two nodes by key |
| leave the start out | yes: `b <> a` |
| **chains** (Person → *uses* → Phone → *used by* → Person) | **no** |
| **section loops, skip loops** | **no** |
| **a filter per step** | **no** |
| **every supporting link in the drawing** | **no**: a tree, one route per match |

### 5.6 Memory

Read from the code, not measured; at 7.3M nodes and 45M links.

| What | Size |
| --- | --- |
| the packed graph | 1.4 GB (about 18 bytes per link); 1.6 GB for the settled container |
| a rebuild | briefly about twice the packed graph; the container peaked at 3.55 GB right after loading |
| `reach` (counts) | a visited bitset (1 bit per node), frontier and reached lists (8 bytes per node reached): up to about 120 MB if a walk reaches the whole graph |
| a filter | one bitset per condition per type: under 1 MB |
| `neighbourhood` (drawing) | parent and seen hash maps and a queue, about 100 bytes per visited node, at most 50 visits per match: 5 MB at the default 1,000 matches, 50 MB at the maximum 10,000 |
| `path_length` (shortest path) | two 4-byte distance arrays per node, **kept per thread and never shrunk**: 58 MB per thread that has answered one; about 700 MB on 12 threads, 350 MB in the 6-CPU container |

Reads run on rayon's pool, at most one per core: the worst case at once is about cores × 120 MB. The shortest-path
scratch is permanent memory outside the graph's 1.4 GB; the C++ port could cap or share it.

Wayfinder's additions (§6.2): one visited bitset per state (about 1 MB each); frontier entries of about 16 bytes (node
and state), worst case about 580 MB for 5 states each reaching every node, bounded by a cap on objects reached as
Palantir's per-step limits do; distances for drawing every supporting link, a few MB in a hash map of what was reached,
or about 73 MB as full arrays for 5 states.

At OSINT scale (about 1M objects, 6M links): a graph of about 200 MB, at most about 16 MB per query, about 8 MB of
shortest-path scratch per thread.

Palantir publishes no memory figures; its object-count limits (§2.5) bound it, and loading objects past its memory
limit fails with `ResultSizeLimitExceeded`.

## 6. What we'd build

### 6.1 The search definition: segments

Palantir's builder is three kinds of piece (§2.2): a **link pill** between cards, a **step card**, and a **section**
around cards, with START, END and skip lines. A **segment** is a link pill plus the card below it: every card has
exactly one pill above it, and START is the only node without one. A segment is an edge pattern followed by a node
pattern in GQL, and one state of the walk (§6.2).

| UI | GQL | Walk |
| --- | --- | --- |
| START | the first node pattern: `(s:Airport WHERE s.key IN $start)` | the start state |
| link pill | the segment's edge pattern: `-[:A\|B]->`, `<-[…]-` (Reverse), `-[…]-` (Any); a backing-object filter is a `WHERE` on the edge | the state's link types and direction |
| step card | the segment's node pattern: `(n:Flight\|Airport WHERE …)`; Any Object Type is `(n)` | the state's object types |
| filters for each type in a card | `WHERE (n:Flight AND n.airTime <= 150) OR (n:Airport AND …)` | a bitset per type on the state |
| intersection objects | `AND n.key IN ['JFK']` | a bitset of those objects |
| step repeat N | the segment quantified: `{1,N}` | a transition back to itself, N times at most |
| section ×N | the section's segments in parentheses, quantified: `( … ){1,N}` | a transition from its last state to its first |
| skip line | path union: `( long route \| short route )` | an extra transition forward |
| END | the last node pattern, the variable returned | the matching states |
| parameters | `$name` | values bound before the walk |
| counts on each card | not GQL | objects reached in each state |

Stored as JSON, edited by the UI; GQL text is generated from it for display and a console:

```
start:  { objects }
blocks: [ Segment | Section ]
    Segment: { id, link: { types: [{ linkType, direction, filters }] | 'any' },
               step: { types: [{ objectType, filters }] | 'any', intersect?, repeat? } }
    Section: { id, blocks: Segment[], repeat }
end:    segmentId
skips:  [{ from: segmentId, to: segmentId, link }]
```

**Skips only go forward**, as Palantir draws them: from a step to a later one, possibly out of a section. Every search
is then a regular pattern and always compiles to GQL, sometimes by copying a segment. A backward skip would be a loop
GQL can't write cleanly; that's what sections are for.

The connecting-flights search (§2.3: START at SFO; a ×5 section of Flight, air time at most 150 and departing 1–10
January, then Airport, not SFO; END at Airport JFK; a skip from Flight to END) compiles to:

```
MATCH ANY SHORTEST
  (s:Airport WHERE s.key = 'SFO')
  ( -[:departs]->  (:Flight  WHERE airTime <= 150 AND departure IN [$from, $to])
    -[:arrives]->  (:Airport WHERE key <> 'SFO') ){0,4}
  -[:departs]->    (:Flight  WHERE airTime <= 150 AND departure IN [$from, $to])
  -[:arrives]->    (e:Airport WHERE e.key = 'JFK')
RETURN e
```

Simplified: GQL wants each quantified group to begin and end on a node, and juxtaposed node patterns merge. The skip
from Flight to END means "the last flight may land at the end airport": the section 0 to 4 times, then one flight into
JFK. These are the one-to-five-flight paths in Palantir's query paths.

`ANY SHORTEST` is ProximaDB's meaning of a match (each end object once, at its shortest distance), so its answers are
correct by the standard without enumerating paths.

### 6.2 One walk over (object, state) pairs

A **state** is a position in the search: "which step am I at". The walk tracks pairs (object, state), not objects.

The search: from Jelle, "Person → *uses* → Phone → *used by* → Person" repeated 1 to 2 times, keeping people in NL.
The data: Jelle uses P1; P1 is used by Nathalie (NL) and Markus (DE); Markus uses P2; P2 is used by Anna (NL).

| State | Where the walk is | Follow | Onto | Next | Match? |
| --- | --- | --- | --- | --- | --- |
| S0 | at the start person | *uses*, forward | Phone | S1 | |
| S1 | at a phone, round 1 | *uses*, backward | Person | S2 | |
| S2 | at a person, after 1 round | *uses*, forward | Phone | S3 | if NL |
| S3 | at a phone, round 2 | *uses*, backward | Person | S4 | |
| S4 | at a person, after 2 rounds | – | | | if NL |

The walk: (Jelle, S0) → (P1, S1) → (Nathalie, S2) match, (Markus, S2) continues → (P2, S3) → (Anna, S4) match.
Result: Nathalie and Anna; Markus and both phones drawn as "via".

The same object can be at different positions (P1 at S1, and again at S3 from Nathalie), so the walk keeps one
visited bitset **per state**: about 1 MB per state per 7M nodes.

| SA V2 feature | As states |
| --- | --- |
| a step | a state, its link type and direction |
| a filter on a step | a bitset on that state |
| Any Object Type | a state that follows every link type |
| a section loop | its states repeated per round; unlimited: a transition back, stopped by the hop limit |
| a skip loop | an extra transition that jumps ahead |
| counts on each card | objects reached in each state, from the same walk |

Palantir lists **paths**, which multiply (hence 500 per start type). States **add**: one walk, no path limit. This is
the standard evaluation of regular path queries (the product of the graph and an automaton), as GQL's quantified
paths are usually run. Push, pull, the threads and the packed tables stay as they are.

Also needed:

- **Drawing every supporting link:** after the forward walk, walk back from the matches keeping every link from
  distance *d* to *d* + 1. Vertex's "prune backward, connect links", from distances the walk already has.
- **Path mode:** whether a path may revisit an object (GQL's `TRAIL`, `ACYCLIC`); default acyclic, so the start never
  comes back as a result.
- **Link via:** an intermediary object is either one edge carrying its properties (as Vertex draws it) or two steps
  through the object. The definition allows both.

### 6.3 Live results while the search is built

A preview feels live under about 100 ms per edit; ProximaDB walks take 2–30 ms. So, unlike Vertex's "Stage Query":

1. **Counts on every card, on every change:** a count-only walk (all cores, nothing drawn), one count per state.
2. **The drawing after a pause** of about 150–250 ms: matches and supporting links, faint on the canvas; properties
   for those few hundred objects from Postgres by key, in a few ms.
3. **Stale answers dropped:** each request tagged with its edit; responses for older edits ignored.

Watch: concurrency (at 7.3M nodes, 166 filtered walks/s; cache each step's result if it gets tight), hubs (counts stay
fast; the drawing stops at its limit and says "12,400 found, showing 1,000"), and the unmeasured drawing path.

Object Explorer can feel the same on Postgres at OSINT scale: a filtered `COUNT` per card, a `GROUP BY` per histogram.

### 6.4 Where each question runs

| Question | Where |
| --- | --- |
| Object Explorer's filters, counts, histograms, pivots | Postgres |
| one-hop Branch out | Postgres (0.14 ms measured) or ProximaDB |
| deep walks, filters along the way, paths, Wayfinder | ProximaDB |
| properties of drawn objects | Postgres, by type and key |
| histogram over what's on the canvas | Postgres, by key |
| histogram over a whole deep result (100k objects) | ProximaDB, counting by property itself |

### 6.5 Still to do in ProximaDB

1. Port to C++ with no behaviour change.
2. The state-machine walk: chains, per-step filters, section and skip loops.
3. Drawing every supporting link.
4. Measure the drawing path; add an OSINT-shaped dataset.
5. Feed it from Holocron: per-object-type edit sequences against ProximaDB's one global sequence; local files and a
   schema fixed at boot against Quarry's signed URLs and changing types.

## 7. Names

| Thing | Name | Why |
| --- | --- | --- |
| the graph app | **Constellation** | separate stars that make sense once joined; "Graph" is generic, "Vertex" one node |
| the search app | **Object Explorer** | plain and clear; singular, like "file explorer" |
| one hop, in the right-click menu | **Branch out ▸** Phones, People, All linked objects | a node grows branches to what it links to; not "Search Around" (trademark) |
| the multi-step builder | **Wayfinder** | after Star Wars' Sith wayfinder, which finds the way to what's hidden |
| Object Explorer's move-the-whole-set | **Pivot to ▸** (proposed) | the OSINT community's word, and Foundry's |
| a saved Wayfinder search | **route** (proposed) | |
| what each app saves | **Object exploration**, **Constellation** | as in the New menu |

Rejected: "Explore around" and "Look around" (the trademark's pattern), "Expanse" (a noun, and a TV series), "Expand"
(fine, but generic; it also means opening a collapsed group), "Sweep" and "Probe" (taken in Quarry), Orion (the
SolarWinds hack), Hydra (a password cracker), Argo (Argo CD on Kubernetes). Dune's Thumper (transforms that call data
in) and Face Dancer (alias and sock-puppet detection) are kept as ideas; invented Dune words carry trademark risk.
