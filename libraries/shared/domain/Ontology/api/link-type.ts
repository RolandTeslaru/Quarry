import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Resource } from "../../Library/Resource"
import { LinkType as LinkTypeD } from "../LinkType"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { Validation } from "../Validation"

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

    /** Every live link type the caller can read, by name — Ontology Studio's home. */
    export namespace List {
        export const Response = z.object({ linkTypes: LinkTypeD.Schema.array() })
        export type  Response = z.infer<typeof Response>
    }

    /** A page of the live link types the caller can read, by name: a picker's list. */
    export namespace Search {
        export const Request = z.object({
            query:          z.string().trim().default(""),         // in its name, or either side's
            objectTypeRids: ObjectTypeD.Rid.array().default([]),   // only those that use one of these; empty: any
            offset:         z.number().int().min(0).default(0),
            limit:          z.number().int().min(1).max(100).default(50),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            linkTypes:  LinkTypeD.Schema.array(),
            nextOffset: z.number().int().nullable(),    // the next page's `offset`; null: this was the last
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

    export async function list(api: AxiosInstance): Promise<List.Response> {
        const { data } = await api.get("/api/ontology/link-types")
        return List.Response.parse(data)
    }

    // A POST: the object types are a body, not a query string.
    export async function search(api: AxiosInstance, req: z.input<typeof Search.Request>): Promise<Search.Response> {
        const { data } = await api.post("/api/ontology/link-types/search", req)
        return Search.Response.parse(data)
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
