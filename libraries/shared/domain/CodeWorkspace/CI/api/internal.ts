import { z } from "zod"
import { CheckRun as CheckRunD } from "../CheckRun"
import { Check as CheckD } from "../Check"

/** A check run's reports, as RunCheckProcessor makes them to CIService. */
export namespace Internal {

    /** A check run, as RunCheckProcessor runs it (docs/design/code-workspaces/checks.md §3). Each refuses (409) once the run isn't the runner's — canceled, or already taken. */
    export namespace CheckRun {

        export const Response = z.object({ checkRun: CheckRunD.Schema })
        export type  Response = z.infer<typeof Response>

        /** Taking a scheduled run — once: what to run, and a token acting as the pusher. */
        export namespace Start {
            export const Response = z.object({
                checkRun: CheckRunD.Schema,
                steps:    CheckD.Config.Step.array(),        // quarry-ci.yml's, in order
                token:    z.string().min(1),
            })
            export type Response = z.infer<typeof Response>
        }

        /** A step starting (`running`) or ending; `index` counts quarry-ci.yml's steps from 0. */
        export namespace Step {
            export const Request = z.object({
                status:     z.enum(CheckRunD.REPORTED_STEP_STATUSES),
                exitCode:   z.number().int().nullable().default(null),
                startedAt:  z.coerce.date(),
                finishedAt: z.coerce.date().nullable().default(null),
                log:        z.string().default(""),           // the server keeps the last LOG_TAIL_BYTES
            })
            export type Request = z.infer<typeof Request>
            export type Input   = z.input<typeof Request>
        }

        export namespace Finish {
            export const Request = z.discriminatedUnion("status", [
                z.object({
                    status:   z.literal("succeeded"),
                    manifest: z.unknown().nullable().default(null),     // quarry/publish-transforms' output; checked by the server
                }),
                z.object({
                    status:  z.literal("failed"),
                    failure: CheckRunD.Failure,
                }),
            ])
            export type Request = z.infer<typeof Request>
            export type Input   = z.input<typeof Request>
        }
    }
}
