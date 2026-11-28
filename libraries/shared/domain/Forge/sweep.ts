import { z } from "zod"
import { Foundations } from "../Foundations"

/** Forge's sweeps, run in the server (`@Sweep`). See docs/design/forge.md. */
export namespace Sweep {

    /**
     * Every minute: running jobs whose ForgeAgent stopped heartbeating, handled as a failed attempt — tried again while
     * their build's failure strategy allows, failed otherwise.
     */
    export namespace SilentJobs {
        export const Result = z.object({
            retried: z.number().int(),
            failed:  z.number().int(),
        })
        export type  Result = z.infer<typeof Result>

        export const Definition = Foundations.Sweep.define({
            service: "forge",
            name:    "silent-jobs",
            result:  Result,
            every:   60_000,
        })
    }
}
