import { z } from "zod"
import { Kubes } from "../../../Kubes"
import { Run } from "./Run"
import type { Check } from "."

/**
 * The Kubes job backing one run of a check: its pod, from the IDE image, clones the commit and runs quarry-ci.yml's
 * steps. Deleted when the run ends, or by Kubernetes once the run's longest possible time has passed.
 */
export namespace Job {

    export const Schema = Kubes.Job.Schema.extend({
        runRid: Run.Rid,
    })

    /** Reserved for a check, and the most it may use: `uv sync` and tests burst, then idle. */
    export const RESOURCES: Kubes.Spec.Resources = {
        requests: { cpuCores: 1, memoryGb: 1 },
        limits:   { cpuCores: 2, memoryGb: 4 },
    }

    /** Where the checkout is (quarry-check-setup). */
    export const REPOSITORY = "/workspace/repo"

    /** Clone and venv; `uv sync` is a step of the file's. */
    export const SETUP_TIMEOUT_MINUTES = 10

    /**
     * uv's cache, shared by every check: the IDE image keeps it in /workspace/.cache/uv, so a warm `uv sync` installs
     * without downloading. Made by the first check to mount it, kept after.
     */
    export const CACHE_VOLUMES: Record<string, string> = {
        "quarry-cache-code-workspace": "/workspace/.cache",
    }

    /** What `uses:` runs: stdout is its result (the manifest), stderr its log. */
    export const USES_COMMANDS: Record<Check.Uses, string> = {
        "quarry/publish-transforms": "python -m quarry.transforms.manifest",
    }

    /** Lives as long as the run could: its setup and every step at their timeouts, and a few minutes more. */
    export function getSpec(steps: Check.Config.Step[], image: Kubes.Image): Kubes.Spec.Job {

        let lifetimeMinutes = SETUP_TIMEOUT_MINUTES + 5

        for (const step of steps)
            lifetimeMinutes += step.timeoutMinutes

        return {
            image,
            resources: RESOURCES,
            directory: REPOSITORY,
            files:     {},
            env:       {},
            volumes:   CACHE_VOLUMES,
            setup:     [],
            lifetimeMinutes,
        }
    }
}
export type Job = z.infer<typeof Job.Schema>
