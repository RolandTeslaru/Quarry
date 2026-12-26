import * as BuildMod    from "./build"
import * as JobMod      from "./job"
import * as RecipeMod   from "./recipe"
import * as ScheduleMod from "./schedule"

/** Forge's HTTP surface for users — mirrors the forge, job and schedule http controllers. */
export namespace API {
    export import Build    = BuildMod.Build
    export import Job      = JobMod.Job
    export import Recipe   = RecipeMod.Recipe
    export import Schedule = ScheduleMod.Schedule
}
