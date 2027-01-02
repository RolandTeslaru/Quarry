import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { Resource as ResourceAPI } from "../../Library/api/resource"
import { ActionType as ActionTypeD } from "../ActionType"
import { Edit } from "../Edit"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { Property } from "../Property"
import { ObjectType as ObjectTypeAPI } from "./object-type"

import Pagination = Foundations.Pagination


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



    export namespace List {

        export const Request = ResourceAPI.List.Request.omit({ query: true }).extend({
            searchText:             z.string().trim().default(""),
            objectTypeRids:         ObjectTypeD.Rid.array().default([]),       // that write any of these; empty: any
            includeObjectTypeMetas: z.boolean().optional(),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            items:       ActionTypeD.Schema.array(),
            objectTypes: ObjectTypeAPI.Meta.GetMany.Response.shape.objectTypes.optional(),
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



    // One run of the action type with the form's values: its edits, stored in Holocron's edit queue, not yet applied
    // to an index. Needs read on the action type and on its object type.
    export namespace Execute {

        // The form's values, by parameter. An object parameter's value is the picked object's primary key. A
        // parameter left out leaves the properties it maps untouched; one given as null empties them.
        export const Request = z.object({
            parameters: z.record(ActionTypeD.Parameter.ApiName, Property.Value).default({}),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            edits: Edit.Schema.array(),
        })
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

    export async function execute(api: AxiosInstance, rid: ActionTypeD.Rid, req: z.input<typeof Execute.Request>): Promise<Execute.Response> {
        const { data } = await api.post(`/api/ontology/action-types/${rid}/execute`, req)
        return Execute.Response.parse(data)
    }
}
