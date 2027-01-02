import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Foundations } from "../../Foundations"
import { Resource } from "../../Library/Resource"
import { LinkType as LinkTypeD } from "../LinkType"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { Validation } from "../Validation"
import { ObjectType as ObjectTypeAPI } from "./object-type"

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

    export namespace List {

        const ObjectTypeRids = ObjectTypeD.Rid.array().min(1)

        export const Match = z.discriminatedUnion("type", [
            z.strictObject({
                type:           z.literal("endpoint"),
                objectTypeRids: ObjectTypeRids,
            }),
            z.strictObject({
                type:               z.literal("directional"),
                direction:          LinkTypeD.Direction.default("forward"),
                fromObjectTypeRids: ObjectTypeRids.optional(),
                toObjectTypeRids:   ObjectTypeRids.optional(),
            }).refine(
                match => match.fromObjectTypeRids || match.toObjectTypeRids,
                "Choose at least one endpoint",
            ),
            z.strictObject({
                type:                  z.literal("backing"),
                backingObjectTypeRids: ObjectTypeRids,
            }),
        ])
        export type Match = z.infer<typeof Match>

        export const Request = Pagination.Offset.generateSchema({ limit: 20 }).extend({
            match:                  Match.optional(),
            fromObjectTypeRids:     ObjectTypeD.Rid.array().default([]),       // empty: any
            toObjectTypeRids:       ObjectTypeD.Rid.array().default([]),       // empty: any
            includeObjectTypeMetas: z.boolean().optional(),
            searchText:             z.string().trim().default(""),
            sort:                   Sort.generateSchema(["name", "displayName", "updatedAt"]).default({
                by:        "name",
                direction: "asc",
            }),
        }).strict()
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            items:       LinkTypeD.Schema.array(),
            objectTypes: ObjectTypeAPI.Meta.GetMany.Response.shape.objectTypes.optional(),
            nextOffset:  Pagination.Offset.Next,
        })
        export type  Response = z.infer<typeof Response>
    }

    export namespace GetMany {
        export const Request = z.object({ rids: LinkTypeD.Rid.array() })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ linkTypes: z.record(LinkTypeD.Rid, LinkTypeD.Schema) })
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

    export async function getMany(api: AxiosInstance, request: GetMany.Request): Promise<GetMany.Response> {
        const { data } = await api.post("/api/ontology/link-types/get-many", request)
        return GetMany.Response.parse(data)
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
