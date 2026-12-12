import { z } from "zod"
import { Dataset as DatasetD } from "../../Dataset/Dataset"
import { Resource } from "../../Library/Resource"
import { MCP } from "../../MCP"
import { Storage } from "../../Storage"
import { Dataset as API } from "../api/dataset"
import { Transaction } from "../Transaction"
import { Version } from "../Version"


export namespace Dataset {

    export const Handle = MCP.Handle.generateSchema<DatasetD.Rid>()
        .describe("The handle returned by quarry_dataset_open.")
    export type Handle = z.infer<typeof Handle>

    export const Selection = z.object({
        rid:      DatasetD.Rid,
        sequence: DatasetD.Sequence.optional(),
    })
    export type Selection = z.infer<typeof Selection>

    const RowLimit = API.Preview.Query.shape.limit.removeDefault().max(100).default(10)



    export namespace Open {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(DatasetD.Rid)
                .describe("Absolute Library path such as /Sales/Analytics/orders, or a dataset RID."),
            sequence: API.Preview.Query.shape.sequence
                .describe("A committed version from quarry_dataset_list_versions. Omit for the latest."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            handle:       Handle,
            name:         DatasetD.Schema.shape.name,
            description:  DatasetD.Schema.shape.description,
            sequence:     Version.Schema.shape.sequence,
            lastSequence: DatasetD.Schema.shape.lastSequence,
            rowCount:     Version.Schema.shape.rowCount,
            fileCount:    z.number().int().nonnegative(),
            schema:       Version.Schema.shape.schema,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListVersions {

        export const Request = API.GetHistory.Query.extend({
            handle: Handle,
            limit:  API.GetHistory.Query.shape.limit.removeDefault().default(10),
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
            handle: Handle,
            limit:  RowLimit,
        })
        export type Request = z.infer<typeof Request>

        export const Response = API.Preview.Response
        export type Response = API.Preview.Response
    }



    export namespace ListFiles {

        export const Request = z.object({
            handle: Handle,
            offset: z.number().int().nonnegative().default(0),
            limit:  z.number().int().min(1).max(100).default(25),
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
            handle: Handle,
            limit:  RowLimit,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            file: API.PreviewFile.Response,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace GetColumnStats {

        export const Request = z.object({
            handle: Handle,
        })
        export type Request = z.infer<typeof Request>

        export const Response = API.GetColumnStats.Response
        export type Response = API.GetColumnStats.Response
    }
}
