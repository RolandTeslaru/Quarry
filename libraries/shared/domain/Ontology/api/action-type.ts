import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { ActionType as ActionTypeD } from "../ActionType"
import { ObjectType as ObjectTypeD } from "../ObjectType"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort


// Action types, at /api/ontology/action-types. Mirrors Ontology's ActionTypeController. An object type's own are
// listed under it: ObjectType.listActionTypes.
export namespace ActionType {

    const One = z.object({
        actionType: ActionTypeD.Schema,
    })



    // In the default ontology. Needs write on the parent folder and read on the object type.
    export namespace Create {

        export const Request = ActionTypeD.Definition.extend({
            parentRid:   Resource.Rid,
            name:        Resource.Name,
            description: z.string().nullable().default(null),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = One
        export type  Response = z.infer<typeof Response>
    }



    // A page of the live action types the caller can read.
    export namespace List {

        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            query:         z.string().trim().default(""),   // in its name or API name
            sort:          Sort.generateSchema(["name", "updatedAt"]).default({ by: "name", direction: "asc" }),
            objectTypeRid: ObjectTypeD.Rid.optional(),      // only those that write it
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            actionTypes: ActionTypeD.Schema.array(),
            nextOffset:  Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }



    // With the object types its effects write, each once, in the order they first appear.
    export namespace Get {

        export const Response = One.extend({
            objectTypeRids: ObjectTypeD.Rid.array(),
        })
        export type  Response = z.infer<typeof Response>
    }



    // Replaces its definition. Needs write on it and read on its object type.
    export namespace Replace {

        export const Request = ActionTypeD.Definition
        export type  Request = z.infer<typeof Request>

        export const Response = One
        export type  Response = z.infer<typeof Response>
    }



    export async function create(api: AxiosInstance, req: z.input<typeof Create.Request>): Promise<Create.Response> {
        const { data } = await api.post("/api/ontology/action-types", req)
        return Create.Response.parse(data)
    }

    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/ontology/action-types/list", req)
        return List.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: ActionTypeD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/ontology/action-types/${rid}`)
        return Get.Response.parse(data)
    }

    export async function replace(api: AxiosInstance, rid: ActionTypeD.Rid, req: Replace.Request): Promise<Replace.Response> {
        const { data } = await api.put(`/api/ontology/action-types/${rid}`, req)
        return Replace.Response.parse(data)
    }
}
