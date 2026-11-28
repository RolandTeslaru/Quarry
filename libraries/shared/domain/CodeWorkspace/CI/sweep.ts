import { z } from "zod"
import { Foundations } from "../../Foundations"

/** CI's sweeps, run in the server (`@Sweep`). See docs/design/jobs.md. */
export namespace Sweep {

    /**
     * Every minute: runs whose worker went silent failed, and what each workspace has waiting scheduled. (Resending
     * lost messages is the outbox sweep's.)
     */
    export namespace CheckRuns {
        export const Result = z.object({
            failed:    z.number().int(),
            scheduled: z.number().int(),
        })
        export type  Result = z.infer<typeof Result>

        export const Definition = Foundations.Sweep.define({
            service: "code-workspace",
            name:    "check-runs",
            result:  Result,
            every:   60_000,
        })
    }
}
