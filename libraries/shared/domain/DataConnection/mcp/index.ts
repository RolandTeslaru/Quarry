import { z } from "zod"
import { Credential } from "../../Keychain/Credential"
import { Resource } from "../../Library/Resource"
import { MCP as McpD } from "../../MCP"
import { API } from "../api"
import { Source } from "../Source"
import { Sync } from "../Sync"



export namespace MCP {

    const Page = McpD.Page.Request.extend({ rid: Source.Rid })

    const Entry = z.object({
        rid:          Source.Rid.in,
        name:         Source.Schema.shape.name,
        parentRid:    Resource.Rid.in,
        definitionId: Source.DefinitionId,
    })

    // Project the location only. Query text and connector settings can contain secrets.
    export const Location = z.object({
        kind:   z.string(),
        schema: z.string().optional(),
        table:  z.string().optional(),
        prefix: z.string().optional(),
    })

    const SyncEntry = z.object({
        rid:              Sync.Rid.in,
        name:             Sync.Schema.shape.name,
        outputDatasetRid: Sync.Schema.shape.outputDatasetRid.in,
        location:         Location,
        enabled:          Sync.Schema.shape.enabled,
        schedule:         Sync.Schedule,
    })



    export namespace ListDefinitions {

        export const Response = z.object({
            definitions: Source.Definition.Schema.pick({
                id:                   true,
                displayName:          true,
                capabilities:         true,
                credentialTemplateId: true,
            }).array(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace List {

        export const Request = API.Source.List.Query.extend(McpD.Page.Request.shape)
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            sources:    Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Source.Rid)
                .describe("Absolute Library path or source RID."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Entry.extend({
            description:     Source.Schema.shape.description,
            outputFolderRid: Resource.Rid.in.nullable(),
            capabilities:    Source.Definition.Capabilities,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Create {

        export const Request = API.Source.Create.Request.extend({
            credentialRid: Credential.Rid.describe("An existing Keychain credential matching the connector template."),
            config: z.strictObject({
                database:  z.string().optional().describe("MongoDB database."),
                bucket:    z.string().optional().describe("S3 or GCS bucket."),
                region:    z.string().optional().describe("S3 region."),
                account:   z.string().optional().describe("Azure storage account."),
                container: z.string().optional().describe("Azure Blob container."),
            }).default({}).describe("Omit for SQL connectors. Never supply credential values."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Entry
        export type Response = z.infer<typeof Response>
    }



    export namespace Test {

        export const Request = z.object({ rid: Source.Rid })
        export type Request = z.infer<typeof Request>

        export const Response = API.Source.Test.Response.pick({ ok: true })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListTables {

        export const Request = Page.extend({
            schema: Source.Table.shape.schema.optional(),
        })
        export type Request = z.infer<typeof Request>

        export const Response = API.Source.Explore.Response.extend({
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace BrowseFiles {

        export const Request = Page.extend(API.Source.Browse.Query.shape)
        export type Request = z.infer<typeof Request>

        export const Response = Source.Folder.extend({
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace PreviewTable {

        export const Request = z.object({
            rid:    Source.Rid,
            schema: Source.Table.shape.schema,
            table:  Source.Table.shape.name,
            limit:  API.Source.PreviewTable.Query.shape.limit.removeDefault().max(100).default(10),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Source.TablePreview
        export type Response = Source.TablePreview
    }



    export namespace ListSyncs {

        export const Request = Page
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            syncs:      SyncEntry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace CreateSync {

        export const Request = API.Sync.Create.Request.omit({ schedule: true }).extend({
            rid:    Source.Rid,
            config: z.discriminatedUnion("kind", [
                z.strictObject({
                    kind:   z.literal("table"),
                    schema: Source.Table.shape.schema.optional().describe("Schema or database from the table listing."),
                    table:  Source.Table.shape.name,
                }),
                z.strictObject({
                    kind:    z.literal("files"),
                    prefix:  API.Source.Browse.Query.shape.prefix,
                    pattern: z.string().optional().describe("File pattern such as *.csv."),
                }),
            ]),
        })
        export type Request = z.infer<typeof Request>

        export const Response = SyncEntry
        export type Response = z.infer<typeof Response>
    }
}
