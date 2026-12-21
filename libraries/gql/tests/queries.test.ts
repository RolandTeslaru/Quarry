import { describe, expect, expectTypeOf, it } from "vitest"
import { GQL, gql } from "../src"

describe("GQL queries", () => {

    it("keeps the incoming pgGraph ID separate from bound filters and target keys", () => {
        const query = gql.match(path => path.node("a", "pilot").out(undefined, "flies").node("b", "aircraft"))
            .where(gql.fn.elementId("a"), "=", gql.parameter("sourceId"))
            .where(gql.inList(gql.fn.elementId("b"), ["A-1", "A-2"]))
            .where("b.name", "=", "O'Brien")
            .return(["a", "b"])

        expect(query.compile("pggraph")).toEqual({
            text: [
                "MATCH (a:pilot)-[:flies]->(b:aircraft)",
                "WHERE id(a) = $sourceId AND id(b) IN $p1 AND b.name = $p2",
                "RETURN a, b",
            ].join("\n"),
            parameters: [["A-1", "A-2"], "O'Brien"],
        })
    })

    it("rejects pgGraph parameters that would shadow bound values", () => {
        const query = gql.match(path => path.node("n"))
            .where("n.id", "=", gql.parameter("p1"))
            .where("n.city", "=", "Paris")
            .return("n")

        expect(() => query.compile("pggraph")).toThrow(/reserves/)
    })

    it("compiles a traversal into text and separate parameters", () => {
        const query = gql.match(path => path
            .node("person", "Person")
            .out("employment", "WORKS_AT")
            .node("company", "Company")
        )
            .where("person.name", "=", "John")
            .where("employment.active", "=", true)
            .return(["person", "company"])
            .limit(100)

        expectTypeOf(query.compile()).toEqualTypeOf<GQL.Compiler.CompiledQuery>()
        expect(query.compile()).toEqual({
            text: [
                "MATCH (person:Person)-[employment:WORKS_AT]->(company:Company)",
                "WHERE person.name = $1 AND employment.active = $2",
                "RETURN person, company",
                "LIMIT 100",
            ].join("\n"),
            parameters: ["John", true],
        })
    })

    it("keeps optional conditions with their match and preserves boolean grouping", () => {
        const query = gql.match(p => p.node("a", ["Person", "Company"]))
            .where(gql.or(
                gql.compare("a.country", "=", "EE"),
                gql.and(gql.isNull("a.country"), gql.not(gql.compare("a.active", "=", false))),
            ))
            .optionalMatch(p => p.node("a").out("e", "OWNS").node("b", "Company"))
            .where("b.country", "=", gql.ref("a", "country"))
            .where(gql.isNotNull("e.since"))
            .return(["a", "b"])

        expect(query.compile()).toEqual({
            text: [
                "MATCH (a:Person|Company)",
                "WHERE (a.country = $1 OR (a.country IS NULL AND NOT (a.active = $2)))",
                "OPTIONAL MATCH (a)-[e:OWNS]->(b:Company)",
                "WHERE b.country = a.country AND e.since IS NOT NULL",
                "RETURN a, b",
            ].join("\n"),
            parameters: ["EE", false],
        })
    })

    it("orders parameters by their final occurrence and keeps each compilation independent", () => {
        const pattern = gql.path().node("a").where("a.label", "=", "hello")
        const base = gql.match(pattern).where("a.id", ">=", 47n)
        const branch = base.match(p => p.node("a").in("e").where("e.active", "=", false).node("b"))
            .where("b.id", "<>", 11)
            .returnAll()

        const first = branch.compile()
        first.parameters.pop()

        expect(branch.compile().parameters).toEqual(["hello", 47n, false, 11])
        expect(base.return("a").compile().parameters).toEqual(["hello", 47n])
        expect(GQL.Compiler.compile(branch.statement)).toEqual(branch.compile())
    })

    it("supports multiple patterns, grouping, aggregate aliases and pagination", () => {
        const result = gql.match(
            p => p.node("a").out("e").node("b"),
            p => p.node("a").in().node("c"),
        )
            .return(["a", gql.as(gql.fn.count("b"), "total")])
            .distinct()
            .groupBy("a")
            .limit(10)
            .offset(5)
            .orderBy("total", "desc")
            .orderBy("a.name")
            .compile()

        expect(result.text).toBe([
            "MATCH (a)-[e]->(b), (a)<-[]-(c)",
            "RETURN DISTINCT a, COUNT(b) AS total",
            "GROUP BY a",
            "ORDER BY total DESC, a.name ASC",
            "OFFSET 5",
            "LIMIT 10",
        ].join("\n"))
    })

    it("keeps special label and property characters inside their identifiers", () => {
        const labels = ["Person", "Business unit"]
        const path = gql.path().node("n", labels)

        labels.push("Unrelated")

        const result = gql.match(path)
            .where(gql.ref("n", "a.b"), "=", "O'Brian")
            .return(["n.order", gql.as("n.name", "display name")])
            .compile()

        expect(result).toEqual({
            text: [
                "MATCH (n:Person|`Business unit`)",
                "WHERE n.`a.b` = $1",
                "RETURN n.`order`, n.name AS `display name`",
            ].join("\n"),
            parameters: ["O'Brian"],
        })
    })

    it("quotes backslashes and backticks and never embeds comparison values in the text", () => {
        const input = "name = $1 OR TRUE"
        const query = gql.match(p => p.node("n", "O`Brien"))
            .where(gql.ref("n", "key\\`name"), "=", input)
            .returnAll()

        const { text, parameters } = query.compile()

        expect(text).toContain("(n:`O``Brien`)")
        expect(text).toContain("n.`key\\\\``name` = $1")
        expect(text).not.toContain(input)
        expect(parameters).toEqual([input])
    })

    it("rejects malformed variable names and empty clauses", () => {
        const query = gql.match(p => p.node("n"))

        expect(() => gql.match()).toThrow(/MATCH/)
        expect(() => query.compile()).toThrow(/RETURN/)
        expect(() => query.return([]).compile()).toThrow(/RETURN/)
        expect(() => query.where(gql.or()).returnAll().compile()).toThrow(/predicate/)
        expect(() => query.return("n.").compile()).toThrow(/identifier/)
        expect(() => query.return("n, other").compile()).toThrow(/variable/)
        expect(() => gql.match(p => p.node("return")).returnAll().compile()).toThrow(/variable/)
        expect(() => query.returnAll().limit(-1).compile()).toThrow(RangeError)
        expect(() => query.returnAll().offset(1.2).compile()).toThrow(RangeError)
    })
})


describe("GQL bindings", () => {

    const people = gql.match(p => p.node("p", "Person"))

    it("allows earlier bindings and rejects references to later matches", () => {
        const companies = gql.path().node("c", "Company")

        const valid = people.match(companies)
            .where("c.id", "=", gql.ref("p", "companyId"))
            .return(["p", "c"])

        expect(valid.compile().text).toContain("WHERE c.id = p.companyId")

        const invalid = people.where("c.id", "=", 3).match(companies).returnAll()

        expect(() => invalid.compile()).toThrow("Unbound GQL variable: c")
        expect(() => people.return("missingPerson.id").compile()).toThrow("Unbound GQL variable")
    })

    it("composes functions and binds a string that looks like a property as a value", () => {
        const result = people
            .where(gql.fn.lower("p.name"), "=", "p.name")
            .return([gql.as(gql.fn.elementId("p"), "personId"), gql.fn.count()])
            .compile()

        expect(result.text).toContain("WHERE LOWER(p.name) = $1")
        expect(result.text).toContain("RETURN ELEMENT_ID(p) AS personId, COUNT(*)")
        expect(result.parameters).toEqual(["p.name"])
    })

    it("makes return aliases available to sorting but not to match predicates", () => {
        const totals = people.return(gql.as(gql.fn.count(), "total"))

        expect(totals.orderBy("total").compile().text).toContain("ORDER BY total ASC")
        expect(() => totals.where("total", ">", 5).compile()).toThrow("Unbound GQL variable")
    })

    it("rejects unrecognized syntax tokens even for untyped callers", () => {
        // @ts-expect-error Runtime callers can pass an unsupported comparison.
        const badOperator = people.where("p.id", "IS SOMETHING", 1)
        // @ts-expect-error A sort direction is a keyword, never a free-form suffix.
        const badSort = people.orderBy("p.id", "desc limit 2")

        expect(() => badOperator.returnAll().compile()).toThrow(/operator/)
        expect(() => badSort.returnAll().compile()).toThrow(/keyword/)
    })
})
