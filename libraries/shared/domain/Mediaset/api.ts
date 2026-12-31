import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../Foundations"
import { Transaction } from "../Catalog/Transaction"
import { Resource } from "../Library/Resource"
import { Resource as ResourceAPI } from "../Library/api/resource"
import { Mediaset } from "./Mediaset"
import { Item as MediaItem } from "./Item"
import { Thumbnail } from "./Thumbnail"
import { Version } from "./Version"

import Pagination = Foundations.Pagination



export namespace API {

    export namespace Create {

        export const Request = Resource.Creation.and(Mediaset.Configuration.Schema)
        export type Request = z.infer<typeof Request>

        export const Response = z.object({ mediaset: Mediaset.Schema })
        export type Response = z.infer<typeof Response>
    }



    export namespace List {

        export const Request = ResourceAPI.List.Request
        export type  Request = ResourceAPI.List.Request

        export const Response = z.object({
            items:      Mediaset.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace Get {

        export const Response = Create.Response
        export type Response = Create.Response
    }



    export namespace Open {

        export const Request = ResourceAPI.Open.Request
        export type Request = ResourceAPI.Open.Request

        export const Response = z.object({
            mediaset: Mediaset.Schema,
            version:  Version.Schema,
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace GetVersion {

        export const Sequence = z.union([z.literal("latest"), z.coerce.number().int().positive().pipe(Transaction.Sequence)])
        export type Sequence = z.infer<typeof Sequence>

        export const Response = z.object({ version: Version.Schema })
        export type Response = z.infer<typeof Response>
    }



    export namespace Upload {

        export const Fields = z.object({
            mode: Transaction.Type.exclude(["delete"]).default("update"),
        })
        export type Fields = z.infer<typeof Fields>

        export const Response = z.object({ items: MediaItem.Schema.array() })
        export type Response = z.infer<typeof Response>
    }



    export async function create(api: AxiosInstance, request: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/mediasets", request)

        return Create.Response.parse(data)
    }



    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/mediasets/list", req)

        return List.Response.parse(data)
    }



    export async function get(api: AxiosInstance, rid: Mediaset.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/mediasets/${rid}`)

        return Get.Response.parse(data)
    }



    export async function open(api: AxiosInstance, rid: Mediaset.Rid, request: Open.Request): Promise<Open.Response> {
        const { data } = await api.post(`/api/mediasets/${rid}/open`, request)

        return Open.Response.parse(data)
    }



    export async function getVersion(
        api:      AxiosInstance,
        rid:      Mediaset.Rid,
        sequence: GetVersion.Sequence = "latest",
    ): Promise<GetVersion.Response> {

        const { data } = await api.get(`/api/mediasets/${rid}/versions/${sequence}`)

        return GetVersion.Response.parse(data)
    }



    export async function upload(
        api:   AxiosInstance,
        rid:   Mediaset.Rid,
        files: File[],
        mode:  Upload.Fields["mode"] = "update",
    ): Promise<Upload.Response> {

        const form = new FormData()
        form.append("mode", mode)

        for (const file of files)
            form.append("file", file, file.name)

        const { data } = await api.post(`/api/mediasets/${rid}/items`, form, { timeout: 0 })

        return Upload.Response.parse(data)
    }



    export namespace Item {

        export namespace Get {

            export const Response = z.object({ item: MediaItem.Schema })
            export type Response = z.infer<typeof Response>
        }



        /** The live ones the user can read: the others are left out. */
        export namespace GetMany {

            export const Request = z.object({ rids: MediaItem.Rid.array().min(1) })
            export type Request = z.infer<typeof Request>

            export const Response = z.object({ items: MediaItem.Schema.array() })
            export type Response = z.infer<typeof Response>
        }



        export namespace GetPageCount {

            // Null for a file without pages, or one too large or damaged to open.
            export const Response = z.object({ count: MediaItem.Page.nullable() })
            export type Response = z.infer<typeof Response>
        }



        export namespace GetThumbnail {

            export const Query = z.object({
                size: z.coerce.number().pipe(Thumbnail.Size),
                page: z.coerce.number().pipe(MediaItem.Page).default(1),
            })
            export type Query = z.infer<typeof Query>
        }



        export namespace History {

            export const Query = z.object({ logicalPath: Transaction.FileChange.LogicalPath })
            export type Query = z.infer<typeof Query>

            export const Response = z.object({ items: MediaItem.Schema.array() })
            export type Response = z.infer<typeof Response>
        }



        export async function get(api: AxiosInstance, rid: MediaItem.Rid): Promise<Get.Response> {
            const { data } = await api.get(`/api/mediasets/items/${rid}`)

            return Get.Response.parse(data)
        }



        export async function getMany(api: AxiosInstance, request: GetMany.Request): Promise<GetMany.Response> {
            const { data } = await api.post("/api/mediasets/items/by-rid", request)

            return GetMany.Response.parse(data)
        }



        export async function getPageCount(api: AxiosInstance, rid: MediaItem.Rid): Promise<GetPageCount.Response> {
            const { data } = await api.get(`/api/mediasets/items/${rid}/page-count`)

            return GetPageCount.Response.parse(data)
        }



        export async function getHistory(
            api:   AxiosInstance,
            rid:   Mediaset.Rid,
            query: History.Query,
        ): Promise<History.Response> {
            const { data } = await api.get(`/api/mediasets/${rid}/history`, { params: query })

            return History.Response.parse(data)
        }



        // A 204 leaves the caller free to display its own file icon.
        export async function getThumbnail(
            api:  AxiosInstance,
            rid:  MediaItem.Rid,
            size: Thumbnail.Size,
            page: MediaItem.Page = 1,
        ): Promise<Blob | null> {

            const { data, status } = await api.get<ArrayBuffer>(`/api/mediasets/items/${rid}/thumbnail`, {
                params:       { size, page },
                responseType: "arraybuffer",
            })

            if (status === 204)
                return null

            return new Blob([data], { type: Thumbnail.MIME_TYPE })
        }



        export async function getContent(api: AxiosInstance, rid: MediaItem.Rid): Promise<Blob> {
            const { data, headers } = await api.get<ArrayBuffer>(`/api/mediasets/items/${rid}/content`, {
                responseType: "arraybuffer",
                timeout:      0,
            })

            return new Blob([data], { type: String(headers["content-type"]) })
        }
    }
}
