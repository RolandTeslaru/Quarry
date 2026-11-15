import { describe, expect, it } from "vitest"
import { Job } from "../Job"

describe("Job", () => {

    it("counts every status before an end as unfinished", () => {
        expect([...Job.UNFINISHED].sort()).toEqual(["running", "scheduled", "waiting"])
        expect(Job.Status.options.filter((status) => !Job.UNFINISHED.includes(status)).sort()).toEqual(["canceled", "failed", "succeeded"])
    })
})
