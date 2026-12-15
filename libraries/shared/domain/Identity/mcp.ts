import { z } from "zod"
import { MCP as McpD } from "../MCP"
import { User } from "./User"
import { Group } from "./Group"



export namespace MCP {

    export const Member = z.object({
        rid:           User.Rid.in,
        displayName:   User.Schema.shape.displayName,
        workspaceRole: User.WorkspaceRole,
    })
    export type Member = z.infer<typeof Member>



    export namespace Directory {

        export const Request = McpD.Page.Request.extend({
            kind:  z.enum(["user", "group"]).default("user"),
            query: z.string().default(""),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            items: z.object({
                rid:  User.Rid.in.or(Group.Rid.in),
                name: z.string(),
            }).array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }
}
