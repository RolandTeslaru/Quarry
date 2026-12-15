import { z } from "zod"
import { MCP as McpD } from "../../MCP"
import { Folder } from "../Folder"
import { Project } from "../Project"
import { Resource } from "../Resource"
import { Project as ProjectAPI } from "../api/project"
import { Folder as FolderAPI } from "../api/folder"
import { Lineage as LineageAPI } from "../api/lineage"



export namespace MCP {

    export const ContainerRid = Project.Rid.or(Folder.Rid)
    export type  ContainerRid = z.infer<typeof ContainerRid>

    const Entry = z.object({
        rid:  Resource.Rid.in,
        type: Resource.Type,
        name: Resource.Base.shape.name,
    })



    export namespace ListProjects {

        export const Request = McpD.Page.Request
        export type Request = McpD.Page.Request

        export const Response = z.object({
            projects:   Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(ContainerRid)
                .describe("Absolute Library path such as /Sales/Analytics, or a project or folder RID."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Entry.extend({
            description: Resource.Base.shape.description,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListChildren {

        export const Request = McpD.Page.Request.extend({ rid: ContainerRid })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            children:   Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Tree {

        const Entry = Resource.TreeEntry.omit({ rid: true }).extend({ rid: Resource.Rid.in })

        export const Request = McpD.Page.Request.extend({
            rid:   ContainerRid,
            depth: z.number().int().min(1).max(20).default(4),
            type:  Resource.Type.optional(),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            items:      Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Resolve {

        export const Request = z.object({ reference: Resource.Reference.Schema })
        export type Request = z.infer<typeof Request>

        export const Response = Entry.extend({
            path:        Resource.Path.in,
            description: Resource.Base.shape.description,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace CreateProject {

        export const Request = ProjectAPI.Create.Request
        export type Request = ProjectAPI.Create.Request
    }



    export namespace CreateFolder {

        export const Request = FolderAPI.Create.Request.extend({ parentRid: ContainerRid })
        export type Request = z.infer<typeof Request>
    }



    export namespace Rename {

        export const Request = Resolve.Request.extend({ name: Resource.Name })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            rid:  Resource.Rid.in,
            name: Resource.Name,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Impact {

        export const Request = McpD.Page.Request.extend(Resolve.Request.shape)
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            resourceCount: z.number().int(),
            affectedCount: z.number().int(),
            downstream:    Entry.array(),
            nextOffset:    McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Trash {

        export const Request = Resolve.Request
        export type Request = Resolve.Request

        export const Response = z.object({ rid: Resource.Rid.in })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListTrash {

        export const Request = McpD.Page.Request
        export type Request = McpD.Page.Request

        export const Response = z.object({
            items:      Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Restore {

        export const Request = z.object({ rid: Resource.Rid })
        export type Request = z.infer<typeof Request>

        export const Response = Trash.Response
        export type Response = Trash.Response
    }



    export namespace Lineage {

        export const Request = McpD.Page.Request.extend({
            reference: Resource.Reference.Schema,
            direction: z.enum(["upstream", "downstream"]),
            depth:     LineageAPI.Get.Request.shape.depth,
            branch:    LineageAPI.Get.Request.shape.branch,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            edges: z.object({
                upstream:      Entry,
                downstream:    Entry,
                declaredByRid: Resource.Rid.in,
            }).array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }
}
