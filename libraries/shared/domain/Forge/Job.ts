import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { Build } from "./Build"
import { Recipe } from "./Recipe"

/** One run of one recipe within a build: a pinned version of each input in, new versions of its outputs out. */
export namespace Job {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"forge", "job">
    export const Rid = Foundations.Rid.generateSchema("forge", "job")
    export const createRid = () => Foundations.Rid.create("forge", "job")

    /**
     * `waiting` for its parents · `queued`: may run — its message is in the outbox, then Redis,
     * until a ForgeAgent with a free slot starts it · `running` · finished (whether the message is in
     * Redis is the durable queue's, not the job's).
     */
    export const Status = z.enum(["waiting", "queued", "running", "succeeded", "failed", "canceled"])
    export type  Status = z.infer<typeof Status>

    export const Schema = z.object({
        rid:                   Rid,
        buildRid:              Build.Rid,
        recipeRid:             Recipe.Rid,
        status:                Status,
        attempt:               z.number().int().positive(),         // 1, then each retry
        inputs:                z.record(Dataset.Rid, Dataset.Sequence).nullable(),  // each input's version, pinned when it's claimed
        failure:               z.object({ message: z.string() }).nullable(),
        queuedAt:              z.coerce.date().nullable(),
        startedAt:             z.coerce.date().nullable(),
        heartbeatAt:           z.coerce.date().nullable(),
        finishedAt:            z.coerce.date().nullable(),
    })

    /** An attempt, claimed: with its recipe, its runtime's token (the build's starter's, the runtime's only), and the job that built the outputs' current versions (null if none did). */
    export const Claim = z.object({
        job:     Schema,
        recipe:  Recipe.Schema,
        token:   z.string(),
        lastJob: Schema.nullable(),
    })
    export type  Claim = z.infer<typeof Claim>

    /** How an attempt ended. A succeeded one's runtime committed its outputs already. */
    export const Outcome = z.object({
        attempt: z.number().int().positive(),
        status:  z.enum(["succeeded", "failed"]),
        failure: z.object({ message: z.string() }).nullable().default(null),
    })
    export type  Outcome = z.infer<typeof Outcome>

    /** Its run-job message: this attempt's. */
    export const getQueueMessage = (job: Pick<Job, "rid" | "attempt">) => ({ jobRid: job.rid, attempt: job.attempt })

    /** Not finished: it may still run, or is running. */
    export const UNFINISHED: readonly Status[] = ["waiting", "queued", "running"]
}
export type Job = z.infer<typeof Job.Schema>
