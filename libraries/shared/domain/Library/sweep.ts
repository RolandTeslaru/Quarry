import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "./Resource"

/** The Library's sweeps, run in the server (`@Sweep`). */
export namespace Sweep {

    /**
     * Daily: what was trashed `Resource.TRASH_RETENTION_DAYS` ago purged, with everything under it, and any purge that
     * started and never finished run again. One that can't be purged yet stays in the trash for the next run.
     */
    export namespace Trash {
        export const Result = z.object({
            purged: z.number().int(),
            failed: z.number().int(),
        })
        export type  Result = z.infer<typeof Result>

        export const Definition = Foundations.Sweep.define({
            service: "library",
            name:    "trash",
            result:  Result,
            every:   24 * 60 * 60_000,
        })

        /** How long a purge may take before a sweep counts it as stuck and runs it again. */
        export const STUCK_AFTER_MS = 60 * 60_000

        /** Trashed before this, a resource is due. */
        export const getDueBefore = (now: Date): Date =>
            new Date(now.getTime() - Resource.TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000)
    }
}
