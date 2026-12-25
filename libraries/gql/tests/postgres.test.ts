import { describe, expect, it } from "vitest"
import { type GQL, gql } from "../src"

const schema: GQL.Schema = {
    nodes: {
        Person:       { table: '"objects"."person"', key: "id" },
        Directorship: { table: '"objects"."directorship"', key: "id" },
        Company:      { table: '"objects"."company"', key: "registry code" },
    },
    links: {
        director:     { column: "directorId" },
        organization: { column: "organizationId" },
    },
}

describe("GQL to Postgres", () => {

    it("joins each link on its holder's foreign key, in either direction", () => {
        const query = gql.match(path => path
            .node("p", "Person")
            .in(undefined, "director")
            .node("d", "Directorship")
            .out(undefined, "organization")
            .node("c", "Company")
        )
            .where(gql.inList(gql.fn.elementId("p"), ["P-1", "P-2"]))
            .where("c.name", "=", "Bolt")
            .return([gql.as(gql.fn.elementId("c"), "company")])
            .limit(10)

        expect(query.compile("postgres", schema)).toEqual({
            text: [
                'SELECT "c"."registry code"::text AS "company"',
                'FROM "objects"."person" "p"',
                'JOIN "objects"."directorship" "d" ON "d"."directorId" = "p"."id"',
                'JOIN "objects"."company" "c" ON "d"."organizationId" = "c"."registry code"',
                'WHERE "p"."id" = ANY($1) AND "c"."name" = $2',
                "LIMIT 10",
            ].join("\n"),
            parameters: [["P-1", "P-2"], "Bolt"],
        })
    })

    it("reuses a variable shared by two paths instead of joining its table again", () => {
        const query = gql.match(
            path => path.node("d", "Directorship").out(undefined, "organization").node("c", "Company"),
            path => path.node("d").out(undefined, "director").node("p", "Person"),
        ).return("p.name")

        const { text } = query.compile("postgres", schema)

        expect(text.match(/"objects"\."directorship"/g)).toHaveLength(1)
        expect(text).toContain('JOIN "objects"."person" "p" ON "d"."directorId" = "p"."id"')
    })

    it("closes a cycle with a condition", () => {
        const query = gql.match(path => path
            .node("p", "Person")
            .in(undefined, "director")
            .node("d", "Directorship")
            .out(undefined, "director")
            .node("p")
        ).return("p.name")

        expect(query.compile("postgres", schema).text).toContain('WHERE "d"."directorId" = "p"."id"')
    })

    it("compares text without case and keeps values out of the SQL", () => {
        const query = gql.match(path => path.node("c", "Company"))
            .where(gql.contains(gql.fn.lower("c.name"), gql.fn.lower(gql.value("O'Õ"))))
            .return("c.name")

        const { text, parameters } = query.compile("postgres", schema)

        expect(text).toContain('strpos(LOWER("c"."name"::text), LOWER($1::text)) > 0')
        expect(parameters).toEqual(["O'Õ"])
    })

    it("escapes property names", () => {
        const query = gql.match(path => path.node("c", "Company")).return(gql.as(gql.ref("c", 'a"; drop'), "x"))

        expect(query.compile("postgres", schema).text).toContain('"c"."a""; drop" AS "x"')
    })

    it("numbers parameters after those of the surrounding statement", () => {
        const parameters: GQL.Compiler.Parameter[] = ["outer"]
        const query = gql.match(path => path.node("c", "Company")).where("c.name", "=", "Bolt").return("c.name")

        expect(query.compile("postgres", schema, parameters).text).toContain('"c"."name" = $2')
        expect(parameters).toEqual(["outer", "Bolt"])
    })

    it("refuses what it can't express", () => {
        const walk = gql.match(path => path
            .node("a", "Person")
            .out(undefined, "director")
            .quantify(1, 3)
            .node("b", "Person")
        ).return("b.name")

        const optional = gql.match(path => path.node("a", "Person"))
            .optionalMatch(path => path.node("b", "Person"))
            .return("a.name")

        expect(() => walk.compile("postgres", schema)).toThrow(/quantified links/)
        expect(() => optional.compile("postgres", schema)).toThrow(/OPTIONAL MATCH/)
    })
})
