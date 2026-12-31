import { describe, expect, expectTypeOf, it } from "vitest"
import "../Records"

type Rid = `ri.example.${string}`

describe("Object methods on records", () => {

    it("keeps typed keys and values through iteration and reconstruction", () => {
        const records: Record<Rid, number> = { "ri.example.first": 1 }

        expectTypeOf(Object.keys(records)).toEqualTypeOf<Rid[]>()
        expectTypeOf(Object.values(records)).toEqualTypeOf<number[]>()
        expectTypeOf(Object.entries(records)).toEqualTypeOf<[Rid, number][]>()
        expectTypeOf(Object.fromEntries(Object.entries(records))).toEqualTypeOf<Record<Rid, number>>()
    })



    it("pairs each key with its own value type", () => {
        const record = {
            count: 2,
            label: "two",
        }

        const rebuilt = Object.fromEntries(Object.entries(record))

        expectTypeOf(rebuilt).toEqualTypeOf<typeof record>()

        for (const [key, value] of Object.entries(record)) {
            if (key === "count")
                expectTypeOf(value).toEqualTypeOf<number>()
            else
                expectTypeOf(value).toEqualTypeOf<string>()
        }

        const name = String("label")

        if (Object.hasOwn(record, name))
            expectTypeOf(name).toEqualTypeOf<"count" | "label">()
    })



    it("lists string keys only and preserves symbols when rebuilding from pairs", () => {
        const hidden = Symbol("hidden")
        const record = {
            7:        "seven",
            [hidden]: 8,
        }

        expectTypeOf(Object.entries(record)).toEqualTypeOf<["7", string][]>()

        expect(Object.keys(record)).toEqual(["7"])
        expect(Object.getOwnPropertySymbols(record)).toEqual([hidden])

        const rebuilt = Object.fromEntries([[hidden, 8]] as const)

        expectTypeOf(rebuilt[hidden]).toEqualTypeOf<8>()
        expect(rebuilt[hidden]).toBe(8)
    })
})
