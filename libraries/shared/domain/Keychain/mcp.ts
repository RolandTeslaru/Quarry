import { z } from "zod"
import { MCP as McpD } from "../MCP"
import { Credential } from "./Credential"
import { Credential as API } from "./api/credential"



export namespace MCP {

    export namespace List {

        export const Request = McpD.Page.Request.extend(API.List.Request.shape)
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            credentials: z.object({
                rid:        Credential.Rid.in,
                name:       Credential.Schema.shape.name,
                templateId: Credential.Template.Id,
            }).array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }
}
