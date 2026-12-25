import { z } from "zod"
import { Git } from "../../CodeWorkspace/Git"
import { ModuleFunctionPath } from "../../CodeWorkspace/ModuleFunctionPath"
import { Dataset } from "../../Dataset/Dataset"
import { Lineage } from "../../Library/Lineage"
import { Resource } from "../../Library/Resource"
import { MCP as McpD } from "../../MCP"
import { API } from "../api"
import { Build } from "../Build"
import { Job } from "../Job"
import { Recipe } from "../Recipe"
import { Schedule } from "../Schedule"



export namespace MCP {

    const RequestedTarget = z.pipe(z.object({
        type: z.enum(["manual", "upstream", "connecting"])
            .describe("manual builds only the named outputs, upstream includes ancestors, connecting starts at inputRids."),
        resourceRids: z.string().array().min(1).describe("Output resource RIDs."),
        inputRids:    z.string().array().min(1).optional().describe("Required for connecting. Use input dataset RIDs."),
    }), Build.Target)

    const Target = z.discriminatedUnion("type", [
        Build.Target.options[0].extend({ resourceRids: Resource.Rid.in.array() }),
        Build.Target.options[1].extend({ resourceRids: Resource.Rid.in.array() }),
        Build.Target.options[2].extend({
            inputRids:    Dataset.Rid.in.array(),
            resourceRids: Resource.Rid.in.array(),
        }),
    ])

    const BuildSummary = z.object({
        rid:         Build.Rid.in,
        status:      Build.Status,
        target:      Target,
        scheduleRid: Schedule.Rid.in.nullable(),
        createdAt:   z.iso.datetime(),
        finishedAt:  z.iso.datetime().nullable(),
    })



    export namespace GetRecipe {

        export const Request = API.GetCurrentRecipe.Query
        export type Request = API.GetCurrentRecipe.Query

        export const Response = z.object({
            recipe: z.object({
                rid:          Recipe.Rid.in,
                producerRid:  Resource.Rid.in,
                transform:    ModuleFunctionPath.Schema.nullable(),
                commit:       Git.Commit.nullable(),
                inputs:       z.record(Resource.Rid.in, Recipe.Input),
                outputs:      z.record(Resource.Rid.in, Recipe.Output),
                compute:      Recipe.Compute,
                publishedAt:  z.iso.datetime(),
            }).nullable(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace GetStaleness {

        export const Request = API.GetStaleness.Request.extend({
            datasetRids: API.GetStaleness.Request.shape.datasetRids.max(100),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            staleness: z.record(Dataset.Rid.in, Lineage.Staleness.Schema.extend({
                changedInputs: Resource.Rid.in.array(),
            })),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListBuilds {

        export const Request = API.ListBuilds.Query.extend({
            limit: McpD.Page.Request.shape.limit,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            builds:     BuildSummary.array(),
            nextBefore: Build.Rid.in.nullable(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace GetBuild {

        export const NO_JOBS = "No jobs were planned. No outputs changed."

        export const Request = McpD.Page.Request.extend({ buildRid: Build.Rid })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            build:   BuildSummary,
            outcome: z.literal(NO_JOBS).optional(),
            jobs:    z.array(z.object({
                rid:        Job.Rid.in,
                recipeRid:  Recipe.Rid.in,
                status:     Job.Status,
                attempt:    Job.Schema.shape.attempt,
                outputRids: Resource.Rid.in.array(),
            })),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace StartBuild {

        export const Request = API.CreateBuild.Request
            .omit({ branch: true })
            .extend({ target: RequestedTarget })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            build:    BuildSummary,
            jobCount: z.number().int().nonnegative(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListSchedules {

        export const Request = McpD.Page.Request.extend(API.Schedule.List.Query.shape)
        export type Request = z.infer<typeof Request>

        export const Entry = z.object({
            rid:        Schedule.Rid.in,
            name:       Schedule.Schema.shape.name,
            paused:     z.boolean(),
            lastFiring: Schedule.Firing.Schema.omit({ message: true }).extend({
                at:       z.iso.datetime(),
                buildRid: Build.Rid.in.nullable(),
            }).nullable(),
        })
        export type Entry = z.infer<typeof Entry>

        export const Response = z.object({
            schedules:  Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace GetSchedule {

        export const Request = z.object({ scheduleRid: Schedule.Rid })
        export type Request = z.infer<typeof Request>

        export const Response = ListSchedules.Entry.extend({
            trigger: z.discriminatedUnion("type", [
                Schedule.Trigger.Time,
                Schedule.Trigger.OnEvent.extend({ datasetRids: Dataset.Rid.in.array() }),
            ]),
            target:          Target,
            forceBuild:      z.boolean(),
            failureStrategy: Build.FailureStrategy.Schema,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace CreateSchedule {

        export const Request = API.Schedule.Create.Request.extend({ target: RequestedTarget })
        export type Request = z.infer<typeof Request>

        export const Response = GetSchedule.Response
        export type Response = GetSchedule.Response
    }



    export namespace EditSchedule {

        export const Request = API.Schedule.Replace.Request.extend({
            scheduleRid: Schedule.Rid,
            target:      RequestedTarget,
        })
        export type Request = z.infer<typeof Request>

        export const Response = GetSchedule.Response
        export type Response = GetSchedule.Response
    }



    export namespace RunSchedule {

        export const Request = GetSchedule.Request
        export type Request = GetSchedule.Request

        export const Response = ListSchedules.Entry
        export type Response = ListSchedules.Entry
    }
}
