import { z } from "zod"
import { Images } from "../../Images"
import { Kubes } from "../../Kubes"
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

    /** Each runtime's image, without its tag: the server's settings give it (its release). */
    export const IMAGES: Record<Config["type"], string> = {
        "code-workspace":  Images.PythonTransforms.NAME,
        "data-connection": Images.PythonTransforms.NAME,
        "holocron":        Images.HolocronRuntime.NAME,
    }

    /** The images' entrypoint, run in the job: its main process only keeps it alive. tini reaps the runtime's children. */
    export const COMMAND = ["tini", "-s", "--", "node", "/opt/quarry/runtime/runtime.js"]

    /** Where the runtime works (the code-workspace runtime's checkout is in it). */
    export const DIRECTORY = "/work"

    /** Reserved for a job: a recipe's compute is the most it may use, as Docker's limits were. */
    export const REQUESTS: Kubes.Spec.Compute = { cpuCores: 0.5, memoryGb: 0.5 }

    /** The longest a job's pod lives: Kubernetes ends it after this, whatever it's doing. */
    export const LIFETIME_MINUTES = 24 * 60

    // One attempt's Kubes job: its runtime's image, the recipe's compute as its limits, and its runtime's cache
    // (`quarry-cache-forge-<type>`: uv's, shared by every job of the type) at /cache. The runtime calls the server at
    // `serverUrl`, as the job's pod reaches it.
    export const getJobSpec = (recipe: Recipe, tag: string, serverUrl: string): Kubes.Spec.Job => {

        const { type } = recipe.runtimeConfig

        return {
            image:           Images.getImage(IMAGES[type], tag),
            resources:       { requests: REQUESTS, limits: recipe.compute },
            directory:       DIRECTORY,
            files:           {},
            env:             { QUARRY_SERVER_URL: serverUrl },
            volumes:         { [`quarry-cache-forge-${type}`]: "/cache" },
            setup:           [],
            lifetimeMinutes: LIFETIME_MINUTES,
        }
    }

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

        /** A line the runtime prints while it runs a job: its answer, its handler's error, or an event (ready, a log line). */
        export const Message = z.discriminatedUnion("type", [Response, Stdio.Error, Stdio.Event.Schema])
        export type  Message = z.infer<typeof Message>
    }
}
