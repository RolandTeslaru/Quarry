import { z } from "zod"
import { Transaction } from "../../Catalog/Transaction"
import { Resource } from "../../Library/Resource"
import { MCP as McpD } from "../../MCP"
import { Storage } from "../../Storage"
import { API } from "../api"
import { Dataset } from "../Dataset"
import { TabularSchema } from "../TabularSchema"
import { Version } from "../Version"



export namespace MCP {

    const Selection = z.object({
        rid:      Dataset.Rid,
        sequence: API.Preview.Query.shape.sequence.describe("A committed version. Omit for the latest."),
    })

    const RowLimit = API.Preview.Query.shape.limit.removeDefault().max(100).default(10)



    export namespace Create {

        export const Request = API.Create.Request
        export type Request = API.Create.Request

        export const Response = z.object({ rid: Dataset.Rid.in })
        export type Response = z.infer<typeof Response>
    }



    export namespace Upload {

        export const Request = API.Upload.Fields.extend({
            rid:      Dataset.Rid,
            mode:     API.Upload.Fields.shape.mode.removeDefault(),
            filename: z.string().regex(/^[^/\\]+\.(csv|json|jsonl|ndjson)$/i),
            text:     z.string().min(1).max(64_000),
        }).strict()
        export type Request = z.infer<typeof Request>

        export const Response = Version.Schema.pick({
            sequence: true,
            schema:   true,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace SetSchema {

        export const Request = API.SetSchema.Request.extend({ rid: Dataset.Rid }).strict()
        export type Request = z.infer<typeof Request>

        export const Response = API.SetSchema.Response
        export type Response = API.SetSchema.Response
    }



    export namespace DetectSchema {

        export const Request = z.strictObject({ rid: Dataset.Rid })
        export type Request = z.infer<typeof Request>

        export const Response = API.DetectSchema.Response
        export type Response = API.DetectSchema.Response
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Dataset.Rid)
                .describe("Absolute Library path such as /Sales/Analytics/orders, or a dataset RID."),
            sequence: Selection.shape.sequence,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            rid:          Dataset.Rid.in,
            name:         Dataset.Schema.shape.name,
            description:  Dataset.Schema.shape.description,
            sequence:     Version.Schema.shape.sequence,
            lastSequence: Dataset.Schema.shape.lastSequence,
            rowCount:     API.GetColumnStats.Response.shape.rowCount.nullable(),
            fileCount:    z.number().int().nonnegative(),
            schema:       Version.Schema.shape.schema,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListVersions {

        export const Request = API.GetHistory.Query.extend({
            rid:   Dataset.Rid,
            limit: API.GetHistory.Query.shape.limit.removeDefault().default(10),
        })
        export type Request = z.infer<typeof Request>

        export const Entry = z.object({
            sequence:      Transaction.Sequence,
            committedAt:   z.iso.datetime().nullable(),
            type:          Transaction.Type,
            addedFiles:    API.GetHistory.Entry.shape.addedFiles,
            addedBytes:    API.GetHistory.Entry.shape.addedBytes,
            schemaChanged: z.boolean(),
        })
        export type Entry = z.infer<typeof Entry>

        export const Response = z.object({
            versions:   Entry.array(),
            nextOffset: API.GetHistory.Response.shape.nextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Preview {

        export const Request = API.Preview.Query.extend({
            ...Selection.shape,
            limit:   RowLimit,
            offset:  McpD.Page.Request.shape.offset,
            columns: API.Preview.Query.shape.columns.describe("Exact column names in the desired order. Omit for all."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = API.Preview.Response.pick({ rows: true }).extend({
            sequence:   Dataset.Sequence,
            schema:     TabularSchema.Schema.pick({ columns: true }).nullable(),
            hasMore:    z.boolean(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListFiles {

        export const Request = Selection.extend({
            offset: McpD.Page.Request.shape.offset,
            limit:  McpD.Page.Request.shape.limit.removeDefault().default(25),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            sequence:   Version.Schema.shape.sequence,
            files:      z.object({
                path:   API.PreviewFile.Query.shape.path,
                format: Storage.File.Format,
                bytes:  z.number().int().nonnegative(),
            }).array(),
            nextOffset: z.number().int().nonnegative().nullable(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace PreviewFile {

        export const MAX_TEXT_CHARS = 8_000

        export const Request = API.PreviewFile.Query.extend({
            ...Selection.shape,
            limit: RowLimit,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            file: API.PreviewFile.Response,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace GetColumnStats {

        export const Request = Selection
        export type Request = z.infer<typeof Request>

        export const Response = API.GetColumnStats.Response
        export type Response = API.GetColumnStats.Response
    }
}
