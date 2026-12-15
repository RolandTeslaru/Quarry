import { z } from "zod"
import { Dataset } from "../../Dataset/Dataset"
import { Recipe } from "../../Forge/Recipe"
import { Kubernetes } from "../../Kubernetes"
import { Resource } from "../../Library/Resource"
import { MCP as McpD } from "../../MCP"
import { API } from "../api"
import { CI } from "../CI"
import { Git } from "../Git"
import { ModuleFunctionPath } from "../ModuleFunctionPath"
import { Workspace } from "../Workspace"



export namespace MCP {

    export const Handle = McpD.Handle.generateSchema<Workspace.Rid>()
        .describe("The IDE handle from quarry_workspace_open.")



    export namespace Open {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Workspace.Rid)
                .describe("Absolute Library path or workspace RID."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            handle:     Handle,
            rid:        Workspace.Rid.in,
            name:       Workspace.Schema.shape.name,
            templateId: Workspace.Schema.shape.templateId,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Create {

        export const Request = API.Create.Request.extend({
            templateId: API.Create.Request.shape.templateId.default("python-transforms")
                .describe("Repository template for the initial commit. The current default is python-transforms."),
            exampleInputRid: API.Create.Request.shape.exampleInputRid
                .describe("For python-transforms, include an example that copies this dataset to <input name> (clean)."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Open.Response.omit({ handle: true })
        export type Response = z.infer<typeof Response>
    }



    export namespace ExecCommand {

        export const DEFAULT_TIMEOUT_SECONDS = 30
        export const MAX_TIMEOUT_SECONDS     = Kubernetes.Exec.DEFAULT_TIMEOUT_SECONDS
        export const MAX_OUTPUT_BYTES        = 12_000

        export const Request = z.object({
            handle:         Handle,
            command:        z.string().min(1).max(64_000),
            timeoutSeconds: z.number().int().min(1).max(MAX_TIMEOUT_SECONDS).default(DEFAULT_TIMEOUT_SECONDS),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Kubernetes.Exec.Result
        export type Response = Kubernetes.Exec.Result
    }



    export namespace ApplyPatch {

        export const Request = z.object({
            handle: Handle,
            patch:  z.string().min(1).max(100_000)
                .describe("Unified Git diff with a/ and b/ paths, including hunk headers and a final newline."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = ExecCommand.Response
        export type Response = ExecCommand.Response
    }



    export namespace ListChecks {

        export const Request = CI.API.ListCheckRuns.Query.extend({
            handle: Handle,
            limit:  z.number().int().min(1).max(20).default(5),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            checks: z.array(z.object({
                rid:        CI.Check.Run.Rid.in,
                branch:     CI.Check.Run.Schema.shape.branch,
                commit:     Git.Commit,
                status:     CI.Check.Run.Status,
                published:  z.boolean(),
                failedStep: CI.Check.Run.Failure.shape.step.nullable(),
                createdAt:  z.iso.datetime(),
            })),
            nextBefore: CI.Check.Run.Rid.in.nullable(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListTransforms {

        export const Request = McpD.Page.Request.extend({ handle: Handle })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            transforms: z.array(z.object({
                recipeRid: Recipe.Rid.in,
                commit:    Git.Commit,
                name:      ModuleFunctionPath.Schema,
                inputs:    z.record(z.string(), Dataset.Rid.in),
                outputs:   z.record(z.string(), Dataset.Rid.in),
            })),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }
}
