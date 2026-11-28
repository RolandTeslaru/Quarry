import { z } from "zod"
import { Foundations } from "../Foundations"

/** Holocron's sweeps, run in the server (`@Sweep`). See docs/design/holocron.md §4. */
export namespace Sweep {

    /**
     * Every 6 hours: each object type with edits still queued indexed again, so they reach its merged dataset even when
     * nothing else starts an indexation. A type with none is left alone.
     */
    export namespace EditQueues {
        export const Result = z.object({
            started: z.number().int(),
            failed:  z.number().int(),
        })
        export type  Result = z.infer<typeof Result>

        export const Definition = Foundations.Sweep.define({
            service: "holocron",
            name:    "edit-queues",
            result:  Result,
            every:   6 * 60 * 60_000,
        })
    }
}
