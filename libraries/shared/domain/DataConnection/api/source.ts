import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource as ResourceD } from "../../Library/Resource"
import { Resource as ResourceAPI } from "../../Library/api/resource"
import { Credential } from "../../Keychain/Credential"
import { Application } from "../../Platform/Application"
import { Source as SourceD } from "../Source"

import Pagination = Foundations.Pagination

export namespace Source {

    export namespace Create {
        export const Request = z.object({
            parentRid:   ResourceD.Rid,
            name:        ResourceD.Name,
            description:  z.string().nullable().default(null),
            definitionId: SourceD.DefinitionId,
            config:       SourceD.Config,                  // validated by the server against the definition
            credentialRid: Credential.Rid.nullable().default(null),   // of the definition's template; needs read on it
            outputFolderRid: ResourceD.Rid.nullable().default(null),  // a project or folder its syncs write to; null: its own folder
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ source: SourceD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** The source types this deployment supports, with their config forms (JSON Schema) — by id. */
    export namespace ListDefinitions {
        export const Response = z.object({ definitions: z.record(SourceD.DefinitionId, SourceD.Definition.Schema) })
        export type  Response = z.infer<typeof Response>
    }

    /** A page of the live sources the caller can see, across projects. */
    export namespace List {

        export const Request = ResourceAPI.List.Request.extend({
            definitionId: SourceD.DefinitionId.optional(),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            sources:    SourceD.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {
        export const Response = z.object({ source: SourceD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** An app opening the source's page: the source, the open recorded (audit). */
    export namespace Open {
        /** Which app opened it — recorded with the open. */
        export const Request = z.object({ application: Application.Id })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ source: SourceD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    /** Runs in the Data Connection service, which decrypts the credential — the server sends it encrypted. */
    export namespace Test {
        export const Response = z.object({ ok: z.boolean(), error: z.string().nullable() })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Explore {
        export const Response = z.object({ tables: SourceD.Table.array() })
        export type  Response = z.infer<typeof Response>
    }

    /** One level of a folder, read live from the source (`?prefix=exports/`, the root by default). Needs read on the source. */
    export namespace Browse {
        export const Query = z.object({ prefix: z.string().default("") })
        export type  Query = z.input<typeof Query>

        export const Response = SourceD.Folder
        export type  Response = z.infer<typeof Response>
    }

    /** A table's first rows, read live from the source (`?limit=`, 100 by default). Needs read on the source and its credential. */
    export namespace PreviewTable {
        export const Query = z.object({ limit: z.coerce.number().int().min(1).max(1000).default(100) })
        export type  Query = z.input<typeof Query>

        export const Response = SourceD.TablePreview
        export type  Response = z.infer<typeof Response>
    }

    export async function create(api: AxiosInstance, req: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/data-connection/sources", req)
        return Create.Response.parse(data)
    }

    export async function listDefinitions(api: AxiosInstance): Promise<ListDefinitions.Response> {
        const { data } = await api.get("/api/data-connection/sources/definitions")
        return ListDefinitions.Response.parse(data)
    }

    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {

        const { data } = await api.post("/api/data-connection/sources/list", req)

        return List.Response.parse(data)
    }

    export async function open(api: AxiosInstance, rid: SourceD.Rid, req: Open.Request): Promise<Open.Response> {
        const { data } = await api.post(`/api/data-connection/sources/${rid}/open`, req)
        return Open.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: SourceD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/data-connection/sources/${rid}`)
        return Get.Response.parse(data)
    }

    export async function test(api: AxiosInstance, rid: SourceD.Rid): Promise<Test.Response> {
        const { data } = await api.post(`/api/data-connection/sources/${rid}/test`)
        return Test.Response.parse(data)
    }

    export async function previewTable(api: AxiosInstance, rid: SourceD.Rid, table: SourceD.Table, query: PreviewTable.Query = {}): Promise<PreviewTable.Response> {
        const { data } = await api.get(`/api/data-connection/sources/${rid}/tables/${encodeURIComponent(table.schema)}/${encodeURIComponent(table.name)}/preview`, { params: query })
        return PreviewTable.Response.parse(data)
    }

    export async function browse(api: AxiosInstance, rid: SourceD.Rid, query: Browse.Query = {}): Promise<Browse.Response> {
        const { data } = await api.get(`/api/data-connection/sources/${rid}/files`, { params: query })
        return Browse.Response.parse(data)
    }

    export async function explore(api: AxiosInstance, rid: SourceD.Rid): Promise<Explore.Response> {
        const { data } = await api.get(`/api/data-connection/sources/${rid}/explore`)
        return Explore.Response.parse(data)
    }
}
