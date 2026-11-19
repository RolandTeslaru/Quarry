import { z } from "zod"
import { Stdio } from "../../Stdio/Stdio"
import { Job } from "../Job"
import { Recipe } from "../Recipe"
import * as ConfigMod from "./Config"

/**
 * What Forge asks of a runtime, over Stdio. Every application's runtime answers
 * these; `Forge.Runtime.Config` says which runtime a recipe uses. See
 * docs/design/forge-runtimes.md.
 */
export namespace Runtime {

    export import Config = ConfigMod.Config

    /** Run one job. */
    export namespace Run {
        export const Request = Stdio.Request.Base.extend({
            pattern: z.literal("run"),
            job:     Job.Schema,
            recipe:  Recipe.Schema,
            token:   z.string(),                               // the runtime's to use, never its children's
            lastJob: Job.Schema.nullable(),                    // the job that built the outputs' current versions: null if none did
        })
        export type  Request = z.infer<typeof Request>

        export const Response = Stdio.Response.Base.extend({
            status:  z.enum(["succeeded", "failed"]),
            failure: z.object({ message: z.string() }).nullable(),   // succeeded: its outputs are committed already
        })
        export type  Response = z.infer<typeof Response>
    }
}
