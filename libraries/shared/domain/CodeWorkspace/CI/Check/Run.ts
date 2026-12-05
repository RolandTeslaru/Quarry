import { z } from "zod"
import { Foundations } from "../../../Foundations"
import { User } from "../../../Identity/User"
import { Workspace } from "../../Workspace"
import { Git } from "../../Git"

/**
 * CI for one pushed branch head: the steps of its quarry-ci.yml, then — if
 * they all pass — its recipes published. docs/design/code-workspaces/checks.md.
 */
export namespace Run {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"code-workspace", "check-run">
    export const Rid = Foundations.Rid.generateSchema("code-workspace", "check-run")
    export const createRid = () => Foundations.Rid.create("code-workspace", "check-run")

    /**
     * `waiting` for its workspace (one runs at a time) · `scheduled`: may run — its message is on its
     * way to a worker (the outbox, then Redis) · `running`: a worker took it · finished · `canceled`:
     * a newer push to the branch superseded it. Forge's (Airflow's) names for the same steps.
     */
    export const Status = z.enum(["waiting", "scheduled", "running", "succeeded", "failed", "canceled"])
    export type  Status = z.infer<typeof Status>

    export const UNFINISHED: readonly Status[] = ["waiting", "scheduled", "running"]

    export namespace Step {

        export const Status = z.enum(["waiting", "running", "succeeded", "failed", "skipped"])
        export type  Status = z.infer<typeof Status>

        export const Schema = z.object({
            name:       z.string(),
            status:     Status,
            exitCode:   z.number().int().nullable(),
            startedAt:  z.coerce.date().nullable(),
            finishedAt: z.coerce.date().nullable(),
            log:        z.string(),                     // the last LOG_TAIL_BYTES
        })

        /** How much of a step's output is kept. */
        export const LOG_TAIL_BYTES = 64 * 1024

        /** A finished run's steps: those that never ran (or never ended) become skipped. */
        export function skipUnfinished(steps: Step[]): Step[] {
            const result: Step[] = []

            for (const step of steps) {
                if (step.status === "waiting" || step.status === "running")
                    result.push({ ...step, status: "skipped" })
                else
                    result.push(step)
            }

            return result
        }
    }
    export type Step = z.infer<typeof Step.Schema>

    /** The server's own steps around the file's: reading quarry-ci.yml, and validating and publishing the manifest. */
    export const PARSE_STEP = "Parse quarry-ci.yml"
    export const PUBLISH_STEP = "Validate & publish"

    export const Failure = z.object({
        step:    z.string(),                            // the step's name
        message: z.string(),
    })
    export type Failure = z.infer<typeof Failure>

    export const Schema = z.object({
        rid:          Rid,
        workspaceRid: Workspace.Rid,
        branch:       Foundations.Branch,
        commit:       Git.Commit,
        status:       Status,
        steps:        Step.Schema.array(),
        published:    z.boolean(),                      // its commit became the branch's recipes
        failure:      Failure.nullable(),
        pushedBy:     User.Rid.nullable(),              // whom it acts as; null = the system
        createdAt:    z.coerce.date(),                   // pushed
        scheduledAt:  z.coerce.date().nullable(),        // its workspace was free: its message added
        startedAt:    z.coerce.date().nullable(),        // a worker took it
        reportedAt:   z.coerce.date().nullable(),        // the worker's last report (start, a step) — silence fails it
        finishedAt:   z.coerce.date().nullable(),
    })

    /** A check step's state as the worker reports it. */
    export const REPORTED_STEP_STATUSES = ["running", "succeeded", "failed"] as const

    /** Where the worker's step `index` (the file's steps, from 0) is in `steps`: after Parse. */
    export const getStepPosition = (index: number): number => index + 1

    /** A step starting (`running`) or ending, as RunCheckProcessor reports it; `index` counts quarry-ci.yml's from 0. */
    export const StepReport = z.object({
        status:     z.enum(REPORTED_STEP_STATUSES),
        exitCode:   z.number().int().nullable().default(null),
        startedAt:  z.coerce.date(),
        finishedAt: z.coerce.date().nullable().default(null),
        log:        z.string().default(""),           // the server keeps the last LOG_TAIL_BYTES
    })
    export type  StepReport = z.infer<typeof StepReport>
    export type  StepReportInput = z.input<typeof StepReport>

    /** How it ended, as RunCheckProcessor reports it: succeeded with its manifest, or failed at a step. */
    export const Outcome = z.discriminatedUnion("status", [
        z.object({
            status:   z.literal("succeeded"),
            manifest: z.unknown().nullable().default(null),     // quarry/publish-transforms' output; checked by the server
        }),
        z.object({
            status:  z.literal("failed"),
            failure: Failure,
        }),
    ])
    export type  Outcome = z.infer<typeof Outcome>
    export type  OutcomeInput = z.input<typeof Outcome>
}
export type Run = z.infer<typeof Run.Schema>
