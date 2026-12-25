import { describe, expect, it } from "vitest"
import { GQL, gql } from "../src"

describe("GQL paths", () => {

    it("places node and relationship predicates inside a shortest path", () => {
        const query = gql.match(path => path
            .as("route")
            .anyShortest()
            .mode("acyclic")
            .node("a", "Person")
            .where("a.id", "=", "P1")
            .out("knows", "KNOWS")
            .where("knows.since", ">=", 2010)
            .quantify(1, 6)
            .node("b", "Person")
            .where("b.id", "=", "P2")
        ).return("route")

        expect(query.compile()).toEqual({
            text: [
                "MATCH route = ANY SHORTEST ACYCLIC (a:Person WHERE a.id = $1)"
                    + "-[knows:KNOWS WHERE knows.since >= $2]->{1,6}(b:Person WHERE b.id = $3)",
                "RETURN route",
            ].join("\n"),
            parameters: ["P1", 2010, "P2"],
        })
    })

    it.each([
        [0, undefined, "*"],
        [1, undefined, "+"],
        [3, undefined, "{3,}"],
        [2, 2, "{2}"],
        [0, 3, "{0,3}"],
        [1, 6, "{1,6}"],
    ] as const)("quantifies the preceding edge with bounds %s and %s", (min, max, expected) => {
        const path = gql.path()
            .node("a")
            .out(undefined, "KNOWS")
            .quantify(min, max)
            .node("b")

        expect(gql.match(path).returnAll().compile().text).toBe(
            `MATCH (a)-[:KNOWS]->${expected}(b)\nRETURN *`,
        )
    })

    it("quantifies a complete two-hop segment and leaves the outer edge alone", () => {
        const coOwners = gql.path()
            .node(undefined, "Person")
            .out(undefined, "OWNS")
            .node(undefined, "Company")
            .in(undefined, "OWNS")
            .node(undefined, "Person")

        const result = gql.match(p => p
            .allPaths()
            .mode("trail")
            .node("a")
            .group(coOwners)
            .quantify(1, 3)
            .node("b")
            .out()
            .node("c")
        ).return(["a", "c"]).compile()

        expect(result.text).toBe(
            "MATCH ALL TRAIL (a)((:Person)-[:OWNS]->(:Company)<-[:OWNS]-(:Person)){1,3}(b)-[]->(c)\nRETURN a, c",
        )
    })

    it("distinguishes undirected edges from matching any direction in alternatives", () => {
        const result = gql.match(p => p
            .as("route")
            .allShortest()
            .node("a")
            .group(
                branch => branch.node().undirected(undefined, "FRIEND").node(),
                branch => branch.node().anyDirection(undefined, ["KNOWS", "MET"]).node(),
            )
            .node("b")
        ).return("route").compile()

        expect(result.text).toBe(
            "MATCH route = ALL SHORTEST (a)(()~[:FRIEND]~() | ()-[:KNOWS|MET]-())(b)\nRETURN route",
        )
    })

    it("builds a path from runtime labels without changing the reusable prefix", () => {
        const origin = gql.path().node("person", "Person")
        let path: GQL.Path = origin

        for (const [label, target] of [["OWNS", "company"], ["OPERATES", "aircraft"]] as const)
            path = path.out(undefined, label).node(target)

        const query = gql.match(path.as("route").shortest(2))
            .return(gql.as(gql.fn.pathLength("route"), "hops"))

        expect(query.compile().text).toBe(
            "MATCH route = SHORTEST 2 (person:Person)-[:OWNS]->(company)-[:OPERATES]->(aircraft)"
                + "\nRETURN PATH_LENGTH(route) AS hops",
        )
        expect(gql.match(origin).returnAll().compile().text).toBe("MATCH (person:Person)\nRETURN *")
    })

    it.each([
        [-1, 2],
        [0, 0],
        [3, 2],
        [1.5, 3],
        [1, Infinity],
        [NaN, 5],
    ])("refuses invalid bounds %s and %s", (min, max) => {
        const path = gql.path().node().out().quantify(min, max).node()

        expect(() => gql.match(path).returnAll().compile()).toThrow(RangeError)
    })

    it("rejects incomplete or misplaced patterns", () => {
        const path = gql.path().node("a")

        expect(() => path.quantify(1)).toThrow(/edge or a path group/)
        expect(() => path.out().quantify(1).quantify(2)).toThrow(/already/)
        expect(() => gql.match(path.in()).returnAll().compile()).toThrow(/start and end/)
        expect(() => gql.match(path.node("b")).returnAll().compile()).toThrow(/Alternate/)
        expect(() => gql.match(path.group()).returnAll().compile()).toThrow(/group/)
        expect(() => gql.match(path.group(path.anyShortest())).returnAll().compile()).toThrow(/outer path/)
    })
})
