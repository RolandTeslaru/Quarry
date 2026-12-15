import { z } from "zod"
import { Resource } from "../Library/Resource"
import { Action } from "./Action"



export namespace MCP {

    export namespace Access {

        export const Request = z.object({ reference: Resource.Reference.Schema })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            rid:     Resource.Rid.in,
            actions: Action.Name.array(),
        })
        export type Response = z.infer<typeof Response>
    }
}
