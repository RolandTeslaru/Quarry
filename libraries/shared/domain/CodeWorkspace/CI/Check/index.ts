import { z } from "zod"
import * as JobMod from "./Job"
import * as RunMod from "./Run"

/** What a check runs (quarry-ci.yml). Its publish step reports a Manifest. docs/design/code-workspaces/checks.md. */
export namespace Check {

    /** One run of a check: for one pushed branch head. */
    export import Run = RunMod.Run

    /** The Kubes job backing a run. */
    export import Job = JobMod.Job

    /** At the repository's root. */
    export const FILE = "quarry-ci.yml"

    /** The steps Quarry provides, by their `uses:`. */
    export const Uses = z.enum(["quarry/publish-transforms"])
    export type  Uses = z.infer<typeof Uses>

    export const DEFAULT_TIMEOUT_MINUTES = 10
    export const MAX_TIMEOUT_MINUTES = 30

    export namespace Config {

        const StepBase = z.object({
            name:           z.string().trim().min(1),
            timeoutMinutes: z.number().int().positive().max(MAX_TIMEOUT_MINUTES).default(DEFAULT_TIMEOUT_MINUTES),
        })

        export const Step = z.union([
            StepBase.extend({ run: z.string().trim().min(1) }).strict(),
            StepBase.extend({ uses: Uses }).strict(),
        ])
        export type Step = z.infer<typeof Step>

        /** quarry-ci.yml, parsed: its steps in order, the last one publishing. */
        export const Schema = z.object({
            steps: Step.array().min(1),
        }).strict().superRefine((config, ctx) => {
            const publishing = config.steps.filter((step) => "uses" in step && step.uses === "quarry/publish-transforms")

            if (publishing.length !== 1)
                ctx.addIssue({ code: "custom", path: ["steps"], message: "Needs exactly one step with `uses: quarry/publish-transforms`" })
            else if (config.steps.at(-1) !== publishing[0])
                ctx.addIssue({ code: "custom", path: ["steps"], message: "`uses: quarry/publish-transforms` must be the last step" })
        })
    }
    export type Config = z.infer<typeof Config.Schema>

    /** A scheduled run, taken by RunCheckProcessor (once): what to run, and a token acting as the pusher. */
    export const Taken = z.object({
        checkRun: Run.Schema,
        steps:    Config.Step.array(),                  // quarry-ci.yml's, in order
        token:    z.string().min(1),
    })
    export type  Taken = z.infer<typeof Taken>
}
