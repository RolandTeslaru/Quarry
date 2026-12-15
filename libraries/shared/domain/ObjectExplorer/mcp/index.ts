import { z } from "zod"
import { Resource } from "../../Library/Resource"
import { Exploration } from "../Exploration"


export namespace MCP {

    export const Get = z.object({
        reference: Resource.Reference.generateSchema(Exploration.Rid)
            .describe("Absolute Library path or object exploration RID."),
    })
    export type Get = z.infer<typeof Get>

    export const Response = Resource.Base.pick({
        name:        true,
        description: true,
    }).extend({
        rid:       Exploration.Rid.in,
        parentRid: Resource.Rid.in,
    })
    export type Response = z.infer<typeof Response>
}
