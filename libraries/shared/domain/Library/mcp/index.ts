import { z } from "zod"
import { MCP as McpD } from "../../MCP"
import { Folder } from "../Folder"
import { Project } from "../Project"
import { Resource } from "../Resource"


export namespace MCP {

    export const ContainerRid = Project.Rid.or(Folder.Rid)
    export type  ContainerRid = z.infer<typeof ContainerRid>

    export const Handle = McpD.Handle.generateSchema<ContainerRid>()
    export type  Handle = z.infer<typeof Handle>

    // The RID's input has the same pattern without the TS-only transform that JSON Schema can't express.
    const Entry = z.object({
        rid:  Resource.Rid.in,
        type: Resource.Type,
        name: Resource.Base.shape.name,
    })



    export namespace ListProjects {

        export const Response = z.object({
            projects: Entry.array(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Open {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(ContainerRid)
                .describe("Absolute Library path such as /Sales/Analytics, or a project or folder RID."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            handle:      Handle,
            type:        Resource.Type,
            name:        Resource.Base.shape.name,
            description: Resource.Base.shape.description,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListChildren {

        export const Request = z.object({
            handle: Handle.describe("The handle returned by quarry_library_open."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            children: Entry.array(),
        })
        export type Response = z.infer<typeof Response>
    }
}
