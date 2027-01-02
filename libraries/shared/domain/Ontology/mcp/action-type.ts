import { z } from "zod"
import { Resource } from "../../Library/Resource"
import { MCP } from "../../MCP"
import { ActionType as Type } from "../ActionType"
import { Edit } from "../Edit"
import { ObjectType } from "../ObjectType"
import { ActionType as API } from "../api/action-type"


export namespace ActionType {

    export const Saved = z.object({ rid: Type.Rid.in })
    export type Saved = z.infer<typeof Saved>



    export namespace List {

        const { searchText, objectTypeRids } = API.List.Request.shape

        export const Request = API.List.Request.omit({ includeObjectTypeMetas: true }).extend({
            searchText:     searchText.describe("Match part of the name or API name, ignoring case."),
            objectTypeRids: objectTypeRids.describe("Limit to actions that write any of these object types."),
        })
        export type Request = z.infer<typeof Request>

        const Entry = z.object({
            rid:            Type.Rid.in,
            name:           Resource.Base.shape.name,
            apiName:        Type.ApiName,
            objectTypeRids: ObjectType.Rid.in.array(),
            effects:        Type.Kind.array(),
        })

        export const Response = z.object({
            actionTypes: Entry.array(),
            nextOffset:  MCP.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Type.Rid)
                .describe("Absolute Library path or action type RID."),
        })
        export type Request = z.infer<typeof Request>

        const Target = { objectTypeRid: ObjectType.Rid.in }

        const Parameter = z.discriminatedUnion("type", [
            Type.Parameter.Primitive.extend({
                foreignKey: z.object(Target).optional(),
            }),
            Type.Parameter.ObjectRef.extend(Target),
        ])

        const Effect = z.discriminatedUnion("kind", [
            Type.Effect.Create.extend(Target),
            Type.Effect.Modify.extend(Target),
            Type.Effect.CreateOrModify.extend(Target),
            Type.Effect.Delete.extend(Target),
        ])

        export const Response = Saved.extend({
            name:        Resource.Base.shape.name,
            description: Resource.Base.shape.description,
            definition:  API.Replace.Request.extend({
                parameters: z.record(Type.Parameter.ApiName, Parameter),
                effects:    Effect.array(),
            }),
        })
        export type Response = z.infer<typeof Response>
    }



    export const Create = API.Create.Request.extend({
        ui: ObjectType.Ui.default({
            icon:  "cube-add",
            color: "blue",
        }),
    })
    export type Create = z.infer<typeof Create>

    export const Replace = z.object({
        rid:        Type.Rid,
        definition: API.Replace.Request,
    })
    export type Replace = z.infer<typeof Replace>



    export namespace Execute {

        export const Request = API.Execute.Request.extend({ rid: Type.Rid })
        export type Request = z.infer<typeof Request>

        const Entry = Edit.Schema.pick({
            kind:       true,
            primaryKey: true,
            sequence:   true,
        }).extend({
            objectTypeRid: ObjectType.Rid.in,
        })

        export const Response = z.object({
            edits: Entry.array(),
        })
        export type Response = z.infer<typeof Response>
    }
}
