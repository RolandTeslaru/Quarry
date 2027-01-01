import { describe, expect, it } from "vitest"
import { LinkType } from "../LinkType"
import { Query } from "../Query"

describe("Query.Filter.LinkedTo", () => {

    it("requires a target at every depth but accepts an unrestricted target", () => {
        const missing = { type: "linkedTo" }

        expect(Query.Filter.LinkedTo.Schema.safeParse(missing).success).toBe(false)
        expect(Query.Filter.LinkedTo.Schema.safeParse({
            ...missing,
            targetScope: { filters: [missing] },
        }).success).toBe(false)

        const linkTypeRid = LinkType.createRid()
        const filter = Query.Filter.LinkedTo.Schema.parse({
            type:        "linkedTo",
            targetScope: {},
            links:       [{
                linkTypeRid,
                backingScope: { text: "director" },
            }],
        })

        expect(filter.links?.[0].direction).toBe("both")
        expect(filter.targetScope).toEqual(Query.Scope.parse({}))
        expect(filter.links?.[0].backingScope?.text).toBe("director")
    })
})
