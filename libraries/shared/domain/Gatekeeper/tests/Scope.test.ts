import { describe, expect, it } from "vitest"
import { Dataset } from "../../Dataset/Dataset"
import { Action } from "../Action"
import { ResourceScope } from "../ResourceScope"
import { Scope } from "../Scope"

describe("Gatekeeper.Scope", () => {

    it("resolves the same resource independently in each service", () => {
        const orders    = Dataset.createRid()
        const customers = Dataset.createRid()

        const scope = Scope.Schema.parse({
            library: {
                default:   "read",
                resources: {
                    [orders]: "none",
                },
            },
            catalog: {
                default:   "none",
                resources: {
                    [orders]: "write",
                },
            },
        })

        expect(Scope.getRankCap(scope, "library", orders)).toBe(0)
        expect(Scope.getRankCap(scope, "library", customers)).toBe(Action.MINIMUM_RANK.read)
        expect(Scope.getRankCap(scope, "catalog", orders)).toBe(Action.MINIMUM_RANK.write)
        expect(Scope.getRankCap(scope, "catalog", customers)).toBe(0)
        expect(Scope.getRankCap(scope, "catalog")).toBe(0)
        expect(Scope.getRankCap(scope, "forge", orders)).toBe(0)
    })

    it("keeps service permissions out of the signed job claim format", () => {
        const job = {
            [Dataset.createRid()]: "read",
        }
        const personal = {
            catalog: {
                default:   "read",
                resources: {},
            },
        }

        expect(ResourceScope.Schema.parse(job)).toEqual(job)
        expect(ResourceScope.Schema.safeParse(personal).success).toBe(false)
        expect(Scope.Schema.safeParse(job).success).toBe(false)
    })
})
