import { z } from "zod"
import { Resource } from "../../Library/Resource"
import { Constellation } from "../Constellation"


export namespace MCP {

    export const Get = z.object({
        reference: Resource.Reference.generateSchema(Constellation.Rid)
            .describe("Absolute Library path or constellation RID."),
    })
    export type Get = z.infer<typeof Get>

    export const Response = Resource.Base.pick({
        name:        true,
        description: true,
    }).extend({
        rid:       Constellation.Rid.in,
        parentRid: Resource.Rid.in,
    })
    export type Response = z.infer<typeof Response>
}
