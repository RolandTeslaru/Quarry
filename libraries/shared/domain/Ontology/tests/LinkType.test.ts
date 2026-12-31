import { describe, expect, it } from "vitest"
import { LinkType } from "../api/link-type"
import { ObjectType } from "../ObjectType"

describe("LinkType.List", () => {

    const rids = [ObjectType.createRid()]

    it("keeps the match independent of pagination", () => {
        const match = {
            type:             "directional",
            direction:        "both",
            toObjectTypeRids: rids,
        }

        expect(LinkType.List.Request.parse({}).match).toBeUndefined()
        expect(LinkType.List.Request.parse({ match }).match).toEqual(match)
        expect(LinkType.List.Request.parse({
            match,
            offset: 20,
        }).match).toEqual(match)
    })



    it("uses the declared direction when none is specified", () => {
        const match = LinkType.List.Match.parse({
            type:               "directional",
            fromObjectTypeRids: rids,
        })

        expect(match).toMatchObject({ direction: "forward" })
    })



    it("rejects mixed, empty and untagged criteria", () => {
        const invalid = [
            {
                type:                  "endpoint",
                objectTypeRids:        rids,
                backingObjectTypeRids: rids,
            },
            {
                type:                  "backing",
                backingObjectTypeRids: rids,
                fromObjectTypeRids:    rids,
            },
            {
                type:           "endpoint",
                objectTypeRids: [],
            },
            { type: "directional" },
            { objectTypeRids: rids },
        ]

        for (const match of invalid)
            expect(LinkType.List.Request.safeParse({ match }).success).toBe(false)

        expect(LinkType.List.Request.safeParse({ objectTypeRids: rids }).success).toBe(false)
    })
})
