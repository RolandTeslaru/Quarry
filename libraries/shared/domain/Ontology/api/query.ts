import type { AxiosInstance } from "axios"
import { z } from "zod"
import { Object as OObject } from "../Object"
import { Property } from "../Property"
import { Quicksearch } from "../Quicksearch"
import { Query as SQL } from "../Query"

export namespace Query {

    export async function quickSearch(
        api:     AxiosInstance,
        request: z.input<typeof Quicksearch.Request>,
    ): Promise<Quicksearch.Response> {

        const { data } = await api.post("/api/ontology/objects/quick-search", request)

        return Quicksearch.Response.parse(data)
    }



    export async function getFilterCounts(
        api:     AxiosInstance,
        request: Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {

        const { data } = await api.post("/api/ontology/objects/quick-search/filter-counts", request)

        return Quicksearch.FilterCounts.Response.parse(data)
    }



    export async function getFilterValues(
        api:     AxiosInstance,
        request: Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        const { data } = await api.post("/api/ontology/objects/quick-search/filter-values", request)

        return Quicksearch.FilterValues.Response.parse(data)
    }



    export async function query(
        api:     AxiosInstance,
        request: z.input<typeof SQL.Request>,
    ): Promise<SQL.Response> {

        const { data } = await api.post("/api/ontology/objects/query", request)

        return SQL.Response.parse(data)
    }



    // The only request that returns an object's properties: lists go without them.
    export namespace GetObject {

        export const Request = z.strictObject({
            rid: OObject.Rid,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            object: OObject.Schema.nullable(),      // null: it's gone, or the caller can't read it
        })
        export type Response = z.infer<typeof Response>
    }



    export async function getObject(api: AxiosInstance, request: GetObject.Request): Promise<GetObject.Response> {

        const { data } = await api.post("/api/ontology/objects/get", request)

        return GetObject.Response.parse(data)
    }



    export namespace GetObjectMetas {

        export const Request = z.strictObject({
            rids: OObject.Rid.array(),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            objects: OObject.Meta.Schema.array(),
        })
        export type Response = z.infer<typeof Response>
    }



    export async function getObjectMetas(
        api:     AxiosInstance,
        request: GetObjectMetas.Request,
    ): Promise<GetObjectMetas.Response> {

        const { data } = await api.post("/api/ontology/objects/get-metas", request)

        return GetObjectMetas.Response.parse(data)
    }



    // Objects of one type, by their value for one property. The biggest group comes first.
    export namespace GroupObjects {

        export const Request = z.strictObject({
            rids:     OObject.Rid.array().min(1),
            property: Property.ApiName,
        }).refine(({ rids }) => new Set(rids.map(OObject.getTypeRid)).size === 1, "The objects must be of one type")
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            groups: z.array(z.object({
                value: Property.Value,
                rids:  OObject.Rid.array(),
            })),
        })
        export type Response = z.infer<typeof Response>
    }



    export async function groupObjects(
        api:     AxiosInstance,
        request: GroupObjects.Request,
    ): Promise<GroupObjects.Response> {

        const { data } = await api.post("/api/ontology/objects/group", request)

        return GroupObjects.Response.parse(data)
    }
}
