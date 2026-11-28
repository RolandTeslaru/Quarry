import { z } from "zod"
import { Foundations } from "../Foundations"
import { Job as JobD } from "./Job"
import { Schedule as ScheduleD } from "./Schedule"

/**
 * Forge's background-job contracts. The server produces (through the durable
 * queue, Forge.DurableQueue.RunJob); ForgeAgents consume. See docs/design/forge.md §2.
 */
export namespace Queue {

    /** Run one attempt of one job. The BullMQ job id is `<rid>_<attempt>`, so a repeated send is ignored. */
    export namespace RunJob {
        export const Job = z.object({
            jobRid:  JobD.Rid,
            attempt: z.number().int().positive(),
        })
        export type  Job = z.infer<typeof Job>

        export const Result = z.object({ status: z.enum(["succeeded", "failed", "skipped"]) })
        export type  Result = z.infer<typeof Result>

        export const Definition = Foundations.Queue.define({
            name:    "forge.run-job",
            job:     Job,
            result:  Result,
            options: { removeOnComplete: 1000, removeOnFail: 1000 },
        })

        export const getQueueJobId = (job: Job): string => `${job.jobRid}_${job.attempt}`
    }

    /** A time schedule's firing, added by its BullMQ job scheduler (id: the schedule's RID). Produced and consumed by the server. */
    export namespace FireSchedule {
        export const Job = z.object({ scheduleRid: ScheduleD.Rid })
        export type  Job = z.infer<typeof Job>

        export const Result = z.object({})

        export const Definition = Foundations.Queue.define({
            name:    "forge.fire-schedule",
            job:     Job,
            result:  Result,
            options: { removeOnComplete: 1000, removeOnFail: 1000 },
        })
    }
}
