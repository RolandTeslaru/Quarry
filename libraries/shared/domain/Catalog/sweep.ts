import { z } from "zod"
import { Foundations } from "../Foundations"

/** Catalog's sweeps, run in the server (`@Sweep`). See docs/design/jobs.md. */
export namespace Sweep {

    /** Hourly: transactions left open too long aborted, and aborted ones' files deleted from the Lake. */
    export namespace Transactions {
        export const Result = z.object({ aborted: z.number().int(), filesDeleted: z.number().int() })
        export type  Result = z.infer<typeof Result>

        export const Definition = Foundations.Sweep.define({
            service: "catalog",
            name:    "transactions",
            result:  Result,
            every:   60 * 60_000,
        })
    }
}
