import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { LinkType } from "../LinkType"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { Validation } from "../Validation"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

export namespace ObjectType {

    /** Its definition: what creating sets and replacing changes. Name, description and place are the Library's. */
    const Definition = ObjectTypeD.Schema.pick({
        apiName:           true,
        pluralDisplayName: true,
        ui:                true,
        backingDatasetRid: true,
        primaryKey:        true,
        titleProperty:     true,
        properties:        true,
    })

    /** An object type, and each property's mapping health against its backing dataset now. */
    const WithMappingHealth = z.object({
        objectType:    ObjectTypeD.Schema,
        mappingHealth: Validation.ObjectType.MappingHealth,
    })

    /** In the default ontology. */
    export namespace Create {
        export const Request = Definition.extend({
            parentRid:   Resource.Rid,
            name:        Resource.Name,
            description: z.string().nullable().default(null),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = WithMappingHealth
        export type  Response = z.infer<typeof Response>
    }

    /**
     * The object types the caller can read, as metadata.
     * `searchText` matches names and API names anywhere, ignoring case.
     */
    export namespace List {
        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            rids:              ObjectTypeD.Rid.array().optional(),
            backingDatasetRid: ObjectTypeD.Schema.shape.backingDatasetRid.optional(),
            includeStatus:     z.boolean().default(false),
            statuses:          ObjectTypeD.Status.array().default([]),     // empty: any
            searchText:        z.string().trim().default(""),
            sort:              Sort.generateSchema(["name", "apiName", "updatedAt", "status"]).default({ by: "name", direction: "asc" }),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            items:      ObjectTypeD.Meta.Schema.array(),
            statuses:   z.record(ObjectTypeD.Rid, ObjectTypeD.Status).optional(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace GetNeighbors {

        export const Request = z.strictObject({
            fromObjectTypeRids: ObjectTypeD.Rid.array().min(1),
            direction:          LinkType.Direction.default("both"),
            searchText:         z.string().trim().default(""),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ objectTypes: ObjectTypeD.Meta.Schema.array() })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Meta {
        /** These object types as meta, by RID: one the caller can't read is left out. What a list of links or actions names. */
        export namespace GetMany {
            export const Request = z.object({ rids: ObjectTypeD.Rid.array() })
            export type  Request = z.infer<typeof Request>

            export const Response = z.object({ objectTypes: z.record(ObjectTypeD.Rid, ObjectTypeD.Meta.Schema) })
            export type  Response = z.infer<typeof Response>
        }

        export async function getMany(api: AxiosInstance, req: GetMany.Request): Promise<GetMany.Response> {
            const { data } = await api.post("/api/ontology/object-types/meta/get-many", req)
            return GetMany.Response.parse(data)
        }
    }

    export namespace Get {
        export const Response = WithMappingHealth
        export type  Response = z.infer<typeof Response>
    }

    /** Replaces its definition. */
    export namespace Replace {
        export const Request = Definition
        export type  Request = z.infer<typeof Request>

        export const Response = WithMappingHealth
        export type  Response = z.infer<typeof Response>
    }

    export namespace RetryInitialization {
        export const Response = z.object({ objectType: ObjectTypeD.Schema })
        export type  Response = z.infer<typeof Response>
    }

    export async function create(api: AxiosInstance, req: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/ontology/object-types", req)
        return Create.Response.parse(data)
    }

    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/ontology/object-types/list", req)
        return List.Response.parse(data)
    }

    export async function getNeighbors(api: AxiosInstance, request: GetNeighbors.Request): Promise<GetNeighbors.Response> {
        const { data } = await api.post("/api/ontology/object-types/neighbors", request)
        return GetNeighbors.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: ObjectTypeD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/ontology/object-types/${rid}`)
        return Get.Response.parse(data)
    }

    export async function replace(api: AxiosInstance, rid: ObjectTypeD.Rid, req: Replace.Request): Promise<Replace.Response> {
        const { data } = await api.put(`/api/ontology/object-types/${rid}`, req)
        return Replace.Response.parse(data)
    }

    export async function retryInitialization(api: AxiosInstance, rid: ObjectTypeD.Rid): Promise<RetryInitialization.Response> {
        const { data } = await api.post(`/api/ontology/object-types/${rid}/retry-initialization`)

        return RetryInitialization.Response.parse(data)
    }
}
