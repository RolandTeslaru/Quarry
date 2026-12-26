import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { LinkType as LinkTypeD } from "../LinkType"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { Validation } from "../Validation"

import Pagination = Foundations.Pagination
import Sort       = Foundations.Sort

export namespace LinkType {

    /** Its definition: what creating sets and replacing changes. */
    const Definition = LinkTypeD.Schema.pick({
        sides:   true,
        backing: true,
    })

    /** A link type, and the health of what backs it, against its datasets and object types now. */
    const WithMappingHealth = z.object({
        linkType:      LinkTypeD.Schema,
        mappingHealth: Validation.LinkType.MappingHealth,
    })

    /** In the default ontology. With no name, it's named after its object types: `Operative ↔ Equipment`. */
    export namespace Create {
        export const Request = Definition.extend({
            parentRid:   Resource.Rid,
            name:        Resource.Name.nullable().default(null),
            description: z.string().nullable().default(null),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = WithMappingHealth
        export type  Response = z.infer<typeof Response>
    }

    /** A page of the live link types the caller can read. No object types in a filter: any. */
    export namespace List {
        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            query:              z.string().trim().default(""),         // in its name, or either side's
            // displayName: the from side's, `Owns` in Company owns Vessel.
            sort:               Sort.generateSchema(["name", "displayName", "updatedAt"]).default({ by: "name", direction: "asc" }),
            objectTypeRids:     ObjectTypeD.Rid.array().default([]),   // on either side, or as the intermediary
            fromObjectTypeRids: ObjectTypeD.Rid.array().default([]),
            toObjectTypeRids:   ObjectTypeD.Rid.array().default([]),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            linkTypes:  LinkTypeD.Schema.array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace Get {
        export const Response = WithMappingHealth
        export type  Response = z.infer<typeof Response>
    }

    /** Replaces its sides and backing. */
    export namespace Replace {
        export const Request = Definition
        export type  Request = z.infer<typeof Request>

        export const Response = WithMappingHealth
        export type  Response = z.infer<typeof Response>
    }

    export async function create(api: AxiosInstance, req: Create.Request): Promise<Create.Response> {
        const { data } = await api.post("/api/ontology/link-types", req)
        return Create.Response.parse(data)
    }

    // A POST: the object types are a body, not a query string.
    export async function list(api: AxiosInstance, req: z.input<typeof List.Request> = {}): Promise<List.Response> {
        const { data } = await api.post("/api/ontology/link-types/list", req)
        return List.Response.parse(data)
    }

    export async function get(api: AxiosInstance, rid: LinkTypeD.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/ontology/link-types/${rid}`)
        return Get.Response.parse(data)
    }

    export async function replace(api: AxiosInstance, rid: LinkTypeD.Rid, req: Replace.Request): Promise<Replace.Response> {
        const { data } = await api.put(`/api/ontology/link-types/${rid}`, req)
        return Replace.Response.parse(data)
    }
}
