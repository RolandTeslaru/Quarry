import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { Resource as ResourceAPI } from "../../Library/api/resource"
import { Constellation } from "../Constellation"

import Pagination = Foundations.Pagination

export namespace API {

    export namespace Create {

        export const Request = Resource.Creation
        export type  Request = Resource.Creation

        export const Response = z.object({ constellation: Constellation.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export namespace List {

        export const Request = ResourceAPI.List.Request
        export type  Request = ResourceAPI.List.Request

        export const Response = z.object({
            constellations: Constellation.Meta.Schema.array(),
            nextOffset:     Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {

        export const Response = z.object({ constellation: Constellation.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Open {

        export const Request = ResourceAPI.Open.Request
        export type  Request = ResourceAPI.Open.Request

        export const Response = Get.Response
        export type  Response = Get.Response
    }

    export namespace Save {

        export const Request = Constellation.Schema.pick({
            nodes:    true,
            links:    true,
            searches: true,
            edgeType: true,
        }).refine(({ nodes, links }) => {
            const objects = new Set(nodes.map(node => node.objectRid))

            return links.every(link => objects.has(link.from) && objects.has(link.to))
        }, "Both ends of every link must be on the canvas")
        export type  Request = z.infer<typeof Request>

        export const Response = Get.Response
        export type  Response = Get.Response
    }



    export async function create(api: AxiosInstance, request: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/constellations", request)

        return Create.Response.parse(data)
    }



    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/constellations/list", req)

        return List.Response.parse(data)
    }



    export async function get(api: AxiosInstance, rid: Constellation.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/constellations/${rid}`)

        return Get.Response.parse(data)
    }



    export async function open(
        api:     AxiosInstance,
        rid:     Constellation.Rid,
        request: Open.Request,
    ): Promise<Open.Response> {
        const { data } = await api.post(`/api/constellations/${rid}/open`, request)

        return Open.Response.parse(data)
    }



    export async function save(
        api:     AxiosInstance,
        rid:     Constellation.Rid,
        request: Save.Request,
    ): Promise<Save.Response> {
        const { data } = await api.put(`/api/constellations/${rid}`, request)

        return Save.Response.parse(data)
    }
}
