import { z } from "zod"
import { Dataset } from "../../Dataset/Dataset"
import { Resource } from "../../Library/Resource"
import { MCP } from "../../MCP"
import { LinkType as Type } from "../LinkType"
import { ObjectType } from "../ObjectType"
import { Validation } from "../Validation"
import { LinkType as API } from "../api/link-type"


export namespace LinkType {

    export const Saved = z.object({ rid: Type.Rid.in })
    export type Saved = z.infer<typeof Saved>

    const Side = Type.Side.Schema.extend({
        objectTypeRid: ObjectType.Rid.in,
    })

    const Sides = z.object({
        from: Side,
        to:   Side,
    })



    export namespace List {

        export const Request = MCP.Page.Request.extend({
            objectTypeRid: ObjectType.Rid.optional().describe("Limit to links from either side of this object type."),
        })
        export type Request = z.infer<typeof Request>

        const Entry = z.object({
            rid:   Type.Rid.in,
            name:  Resource.Base.shape.name,
            sides: Sides,
        })

        export const Response = z.object({
            linkTypes:  Entry.array(),
            nextOffset: MCP.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Type.Rid)
                .describe("Absolute Library path or link type RID."),
        })
        export type Request = z.infer<typeof Request>

        const Backing = z.discriminatedUnion("kind", [
            Type.Backing.ForeignKey,
            Type.Backing.JoinDataset.extend({ datasetRid: Dataset.Rid.in }),
            Type.Backing.IntermediaryObject.extend({ objectTypeRid: ObjectType.Rid.in }),
        ])

        export const Response = Saved.extend({
            name:          Resource.Base.shape.name,
            description:   Resource.Base.shape.description,
            mappingHealth: Validation.LinkType.MappingHealth,
            definition:    z.object({
                sides:   Sides,
                backing: Backing,
            }),
        })
        export type Response = z.infer<typeof Response>
    }



    export const Create = API.Create.Request
    export type Create = API.Create.Request

    export const Replace = z.object({
        rid:        Type.Rid,
        definition: API.Replace.Request,
    })
    export type Replace = z.infer<typeof Replace>
}
