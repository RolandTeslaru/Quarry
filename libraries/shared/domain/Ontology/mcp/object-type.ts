import { z } from "zod"
import { Dataset } from "../../Dataset/Dataset"
import { Pipeline } from "../../Holocron/Pipeline"
import { Resource } from "../../Library/Resource"
import { MCP } from "../../MCP"
import { ObjectType as Type } from "../ObjectType"
import { Validation } from "../Validation"
import { ObjectType as API } from "../api/object-type"


export namespace ObjectType {

    export const Saved = z.object({ rid: Type.Rid.in })
    export type Saved = z.infer<typeof Saved>



    export namespace List {

        export const Request = API.List.Request.omit({
            includeStatus: true,
            statuses:      true,
        }).extend({
            searchText: API.List.Request.shape.searchText.describe("Match part of the name or API name, ignoring case."),
        })
        export type Request = z.infer<typeof Request>

        const Entry = Type.Meta.Schema.pick({
            name:           true,
            apiName:        true,
            propertyCount:  true,
            initialization: true,
        }).extend({
            rid:               Type.Rid.in,
            backingDatasetRid: Dataset.Rid.in,
        })

        export const Response = z.object({
            objectTypes: Entry.array(),
            nextOffset:  MCP.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Type.Rid)
                .describe("Absolute Library path or object type RID."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Saved.extend({
            name:                Resource.Base.shape.name,
            description:         Resource.Base.shape.description,
            initialization:      Type.Initialization,
            initializationError: Type.Schema.shape.initializationError,
            mappingHealth:       Validation.ObjectType.MappingHealth,
            definition:          API.Replace.Request.extend({
                backingDatasetRid: Dataset.Rid.in,
            }),
        })
        export type Response = z.infer<typeof Response>
    }



    export const Create = API.Create.Request.extend({
        ui: Type.Ui.default({
            icon:  "cube",
            color: "blue",
        }),
    })
    export type Create = z.infer<typeof Create>

    export const Replace = z.object({
        rid:        Type.Rid,
        definition: API.Replace.Request,
    })
    export type Replace = z.infer<typeof Replace>



    export const RetryInitialization = z.object({ rid: Type.Rid })
    export type RetryInitialization = z.infer<typeof RetryInitialization>



    export namespace Indexation {

        export const Request = z.object({ rid: Type.Rid })
        export type Request = z.infer<typeof Request>

        const Status = Pipeline.Schema.pick({
            latestVersion: true,
            liveVersion:   true,
            status:        true,
        }).extend({
            mergedDatasetRid: Dataset.Rid.in,
            buildRid:         Pipeline.Schema.shape.buildRid.unwrap().in.nullable(),
            indexedAt:        z.iso.datetime().nullable(),
        })

        export const Response = z.object({
            pipeline: Status.nullable(),
        })
        export type Response = z.infer<typeof Response>

        export const Started = Response.extend({
            started: z.literal(true),
        })
        export type Started = z.infer<typeof Started>
    }
}
