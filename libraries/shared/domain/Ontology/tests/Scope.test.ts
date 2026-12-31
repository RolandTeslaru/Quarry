import { describe, expect, it } from "vitest"
import { LinkType } from "../LinkType"
import { Query } from "../Query"

describe("Query.Filter.LinkedTo", () => {

    it("requires a target at every depth but accepts an unrestricted target", () => {
        const missing = { type: "linkedTo" }

        expect(Query.Filter.LinkedTo.safeParse(missing).success).toBe(false)
        expect(Query.Filter.LinkedTo.safeParse({
            ...missing,
            targetScope: { filters: [missing] },
        }).success).toBe(false)

        const linkTypeRid = LinkType.createRid()
        const filter = Query.Filter.LinkedTo.parse({
            type:         "linkedTo",
            links:        [{ linkTypeRid }],
            targetScope:  {},
            backingScope: { text: "director" },
        })

        expect(filter.links?.[0].direction).toBe("both")
        expect(filter.targetScope).toEqual(Query.Scope.parse({}))
        expect(filter.backingScope?.text).toBe("director")
    })
})
