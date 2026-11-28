import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { Resource } from "../Library/Resource"
import { User } from "../Identity/User"
import { Build } from "./Build"

/** Starts a build on its own: at set times, or when datasets are updated or built. A library resource. See docs/design/schedules.md. */
export namespace Schedule {

    export type  Rid = Foundations.Rid<"forge", "schedule">
    export const Rid = Foundations.Rid.generateSchema("forge", "schedule")
    export const createRid = () => Foundations.Rid.create("forge", "schedule")

    /** When it fires: at the times a cron names, in a time zone, or on an event on any of its datasets. */
    export namespace Trigger {

        export const Cron = z.string().trim().regex(/^(\S+\s+){4}\S+$/, "Five-field cron expression")

        // An IANA name, as Intl knows them: "Europe/Bucharest", "UTC".
        export const TimeZone = z.string().refine(isTimeZone, "Unknown time zone")

        /** `dataset-updated`: a new version on main, whoever wrote it. `dataset-built`: a job writing it succeeded, new data or not. */
        export const Event = z.enum(["dataset-updated", "dataset-built"])
        export type  Event = z.infer<typeof Event>

        export const Time = z.object({
            type:     z.literal("time"),
            cron:     Cron,
            timeZone: TimeZone,
        })
        export type  Time = z.infer<typeof Time>

        export const OnEvent = z.object({
            type:        z.literal("event"),
            event:       Event,
            datasetRids: Dataset.Rid.array().min(1),
        })
        export type  OnEvent = z.infer<typeof OnEvent>

        export const Schema = z.discriminatedUnion("type", [Time, OnEvent])
    }
    export type Trigger = z.infer<typeof Trigger.Schema>

    /** One time its trigger matched: the build it started, or why it started none. */
    export namespace Firing {

        export const Outcome = z.enum(["started", "failed"])
        export type  Outcome = z.infer<typeof Outcome>

        export const Schema = z.object({
            at:       z.coerce.date(),
            outcome:  Outcome,
            buildRid: Build.Rid.nullable(),
            message:  z.string().nullable(),
        })
    }
    export type Firing = z.infer<typeof Firing.Schema>

    export const Schema = Resource.Base.extend({
        rid:             Rid,
        type:            z.literal("schedule"),
        parentRid:       Resource.Rid,
        trigger:         Trigger.Schema,
        target:          Build.Target,
        forceBuild:      z.boolean(),
        failureStrategy: Build.FailureStrategy.Schema,
        ownerRid:        User.Rid,                       // its builds run as them
        paused:          z.boolean(),
        lastFiring:      Firing.Schema.nullable(),
    })

    /** What `schedule:<rid>` names: the delegate a firing's build runs as. */
    export const getVia = (rid: Rid): string => `schedule:${rid}`
}
export type Schedule = z.infer<typeof Schedule.Schema>



function isTimeZone(name: string): boolean {
    try {
        new Intl.DateTimeFormat("en", { timeZone: name })

        return true
    }
    catch {
        return false
    }
}
