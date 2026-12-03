import { Images } from "../../Images"
import { Kubes } from "../../Kubes"
import { Recipe } from "../Recipe"
import * as ConfigMod from "./Config"

/**
 * Where a recipe's jobs run: `Config` says which runtime type a recipe is, and so which application's runner
 * (@ForgeJobRunner) drives its Kubes job, made from the type's image. See docs/design/forge-runtimes.md.
 */
export namespace Runtime {

    export import Config = ConfigMod.Config

    /** Each runtime's image, without its tag: the server's settings give it (its release). */
    export const IMAGES: Record<Config["type"], string> = {
        "code-workspace":  Images.PythonTransforms.NAME,
        "data-connection": Images.PythonTransforms.NAME,
        "holocron":        Images.PythonTransforms.NAME,
    }

    /** Where a job works: its runner's files go in it. */
    export const DIRECTORY = "/work"

    /** Reserved for a job: a recipe's compute is the most it may use, as Docker's limits were. */
    export const REQUESTS: Kubes.Spec.Compute = { cpuCores: 0.5, memoryGb: 0.5 }

    /** The longest a job's pod lives: Kubernetes ends it after this, whatever it's doing. */
    export const LIFETIME_MINUTES = 24 * 60

    // One attempt's Kubes job: its runtime type's image, the recipe's compute as its limits, and the type's cache
    // (`quarry-cache-forge-<type>`: uv's, shared by every job of the type) at /cache. Its runner adds the rest.
    export const getJobSpec = (recipe: Recipe, tag: string): Kubes.Spec.Job => {

        const { type } = recipe.runtimeConfig

        return {
            image:           Images.getImage(IMAGES[type], tag),
            resources:       { requests: REQUESTS, limits: recipe.compute },
            directory:       DIRECTORY,
            files:           {},
            env:             {},
            volumes:         { [`quarry-cache-forge-${type}`]: "/cache" },
            setup:           [],
            lifetimeMinutes: LIFETIME_MINUTES,
        }
    }

}
