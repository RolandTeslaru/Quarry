import { describe, expect, it } from "vitest"
import { Build } from "../Build"
import { Recipe } from "../Recipe"

const [A, B, C, D] = [Recipe.createRid(), Recipe.createRid(), Recipe.createRid(), Recipe.createRid()]

/** A → B, A → C, B → D, C → D */
const diamond: Build.Plan = {
    roots:    [A],
    children: { [A]: [B, C], [B]: [D], [C]: [D], [D]: [] },
}

describe("Build.Plan", () => {

    describe("getParents", () => {

        it("finds every node a node waits for", () => {
            expect(Build.Plan.getParents(diamond, D).sort()).toEqual([B, C].sort())
            expect(Build.Plan.getParents(diamond, B)).toEqual([A])
        })

        it("finds none for a root", () => {
            expect(Build.Plan.getParents(diamond, A)).toEqual([])
        })
    })

    describe("getReadyChildren", () => {

        it("readies a child whose only parent finished", () => {
            expect(Build.Plan.getReadyChildren(diamond, A, new Set([A])).sort()).toEqual([B, C].sort())
        })

        it("holds a child until every parent succeeded", () => {
            expect(Build.Plan.getReadyChildren(diamond, B, new Set([A, B]))).toEqual([])
            expect(Build.Plan.getReadyChildren(diamond, C, new Set([A, B, C]))).toEqual([D])
        })

        it("readies nothing after a leaf", () => {
            expect(Build.Plan.getReadyChildren(diamond, D, new Set([A, B, C, D]))).toEqual([])
        })

        it("throws for a node the plan doesn't have — a broken plan isn't silently a leaf", () => {
            expect(() => Build.Plan.getReadyChildren(diamond, Recipe.createRid(), new Set([A]))).toThrow()
        })

        it("only counts successes: a failed parent never readies its child", () => {
            const chain: Build.Plan = { roots: [A], children: { [A]: [B], [B]: [] } }

            expect(Build.Plan.getReadyChildren(chain, A, new Set())).toEqual([])
        })
    })

    describe("Schema", () => {

        it("takes an empty plan: a build with nothing out of date", () => {
            expect(Build.Plan.Schema.safeParse({ roots: [], children: {} }).success).toBe(true)
            expect(Build.Plan.Schema.safeParse(diamond).success).toBe(true)
        })
    })
})

describe("Build.Target", () => {

    it("accepts the three kinds", () => {
        const dataset = "ri.catalog.main.dataset.01a1729a-975b-70de-8141-89cca28b34d2"

        expect(Build.Target.parse({ type: "manual", resourceRids: [dataset] }).type).toBe("manual")
        expect(Build.Target.parse({ type: "upstream", resourceRids: [dataset] }).type).toBe("upstream")
        expect(Build.Target.parse({ type: "connecting", inputRids: [dataset], resourceRids: [dataset] }).type).toBe("connecting")
    })

    it("needs at least one resource, of any type: what builds it is the recipes' business", () => {
        expect(Build.Target.safeParse({ type: "manual", resourceRids: [] }).success).toBe(false)
        expect(Build.Target.safeParse({ type: "manual", resourceRids: ["ri.library.main.folder.01a1729a-975b-70de-8141-89cca28b34d2"] }).success).toBe(true)
        expect(Build.Target.safeParse({ type: "manual", resourceRids: ["ri.forge.main.build.01a1729a-975b-70de-8141-89cca28b34d2"] }).success).toBe(false)
    })
})
