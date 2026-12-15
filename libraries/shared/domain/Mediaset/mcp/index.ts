import { z } from "zod"
import { Transaction } from "../../Catalog/Transaction"
import { Resource } from "../../Library/Resource"
import { MCP as McpD } from "../../MCP"
import { Item } from "../Item"
import { Mediaset } from "../Mediaset"



export namespace MCP {

    const Page = McpD.Page.Request.extend({ rid: Mediaset.Rid })

    const Entry = z.object({
        rid:      Item.Rid.in,
        path:     Item.Schema.shape.logicalPath,
        sequence: Transaction.Sequence,
        bytes:    Item.Schema.shape.bytes,
        format:   Item.Schema.shape.format,
        mimeType: Item.Metadata.shape.mimeType,
    })



    export namespace Create {

        export const Request = Resource.Creation.extend({
            configuration: Mediaset.Configuration.Schema,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({ rid: Mediaset.Rid.in })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Request = z.object({
            reference: Resource.Reference.generateSchema(Mediaset.Rid)
                .describe("Absolute Library path or mediaset RID."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = Create.Response.extend({
            name:          Resource.Base.shape.name,
            description:   Resource.Base.shape.description,
            configuration: Mediaset.Configuration.Schema,
            sequence:      Transaction.Sequence,
            itemCount:     z.number().int().nonnegative(),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListVersions {

        export const Request = Page
        export type Request = z.infer<typeof Request>

        export const Version = z.object({
            sequence:    Transaction.Sequence,
            committedAt: z.iso.datetime().nullable(),
            type:        Transaction.Type,
            addedItems:  z.number().int().nonnegative(),
            addedBytes:  z.number().int().nonnegative(),
        })
        export type Version = z.infer<typeof Version>

        export const Response = z.object({
            versions:   Version.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ItemHistory {

        export const Request = Page.extend({
            path: Item.Schema.shape.logicalPath,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            items:      Entry.array(),
            nextOffset: McpD.Page.NextOffset,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace ListItems {

        export const Request = Page.extend({
            sequence: Transaction.Sequence.optional().describe("Omit for the latest version."),
            prefix:   z.string().default("").describe("Only include paths starting with this prefix."),
        })
        export type Request = z.infer<typeof Request>

        export const Response = ItemHistory.Response.extend({
            sequence: Transaction.Sequence,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Upload {

        export const MAX_BASE64_CHARS = 64 * 1024

        export const Request = z.object({
            rid:      Mediaset.Rid,
            filename: Resource.Name.regex(/^(?!\.{1,2}$)[^\\\0]+$/, "Use a file name without a directory"),
            base64:   z.base64().min(1).max(MAX_BASE64_CHARS),
            mode:     Transaction.Type.extract(["append", "update"]).default("append"),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            item: Entry,
        })
        export type Response = z.infer<typeof Response>
    }
}
