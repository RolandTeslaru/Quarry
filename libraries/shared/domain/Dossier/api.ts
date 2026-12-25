import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Resource as ResourceAPI } from "../Library/api/resource"
import { Dossier } from "./Dossier"

import Pagination = Foundations.Pagination

export namespace API {

    export namespace Create {

        export const Request = Resource.Creation
        export type  Request = Resource.Creation

        export const Response = z.object({ dossier: Dossier.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export namespace List {

        export const Request = ResourceAPI.List.Request
        export type  Request = ResourceAPI.List.Request

        export const Response = z.object({
            dossiers:   Dossier.Meta.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {

        export const Response = z.object({ dossier: Dossier.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Open {

        export const Request = ResourceAPI.Open.Request
        export type  Request = ResourceAPI.Open.Request

        export const Response = Get.Response.extend({ canWrite: z.boolean() })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Save {

        // The revision it was edited from. If it isn't the latest, the save is refused (409).
        export const Request = Dossier.Schema.pick({
            content:  true,
            revision: true,
        })
        export type  Request = z.infer<typeof Request>

        export const Response = Dossier.Schema.pick({
            rid:      true,
            revision: true,
        })
        export type  Response = z.infer<typeof Response>
    }



    export async function create(api: AxiosInstance, request: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/dossiers", request)

        return Create.Response.parse(data)
    }



    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/dossiers/list", req)

        return List.Response.parse(data)
    }



    export async function get(api: AxiosInstance, rid: Dossier.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/dossiers/${rid}`)

        return Get.Response.parse(data)
    }



    export async function open(
        api:     AxiosInstance,
        rid:     Dossier.Rid,
        request: Open.Request,
    ): Promise<Open.Response> {
        const { data } = await api.post(`/api/dossiers/${rid}/open`, request)

        return Open.Response.parse(data)
    }



    export async function save(
        api:     AxiosInstance,
        rid:     Dossier.Rid,
        request: Save.Request,
    ): Promise<Save.Response> {
        const { data } = await api.put(`/api/dossiers/${rid}`, request)

        return Save.Response.parse(data)
    }
}
