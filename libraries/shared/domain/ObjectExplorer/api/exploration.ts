import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { Resource as ResourceAPI } from "../../Library/api/resource"
import { Exploration as ExplorationD } from "../Exploration"

import Pagination = Foundations.Pagination

export namespace Exploration {

    export namespace Create {

        export const Request = Resource.Creation
        export type  Request = Resource.Creation

        export const Response = z.object({ exploration: ExplorationD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export namespace List {

        export const Request = ResourceAPI.List.Request
        export type  Request = ResourceAPI.List.Request

        export const Response = z.object({
            explorations: ExplorationD.Schema.array(),
            nextOffset:   Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {

        export const Response = z.object({ exploration: ExplorationD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Open {

        export const Request = ResourceAPI.Open.Request
        export type  Request = ResourceAPI.Open.Request

        export const Response = Get.Response
        export type  Response = Get.Response
    }



    export async function create(api: AxiosInstance, request: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/object-explorer/explorations", request)

        return Create.Response.parse(data)
    }



    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/object-explorer/explorations/list", req)

        return List.Response.parse(data)
    }



    export async function get(api: AxiosInstance, rid: ExplorationD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/object-explorer/explorations/${rid}`)

        return Get.Response.parse(data)
    }



    export async function open(api: AxiosInstance, rid: ExplorationD.Rid, request: Open.Request): Promise<Open.Response> {
        const { data } = await api.post(`/api/object-explorer/explorations/${rid}/open`, request)

        return Open.Response.parse(data)
    }
}
