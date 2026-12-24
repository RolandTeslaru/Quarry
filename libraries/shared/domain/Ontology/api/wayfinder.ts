import type { AxiosInstance } from "axios"
import { z } from "zod"
import { Link } from "../Link"
import { Object as OntologyObject } from "../Object"
import { Wayfinder as WayfinderD } from "../Wayfinder"

const References = OntologyObject.Reference.Schema.array()

export namespace Wayfinder {

    export async function getRelationships(api: AxiosInstance): Promise<WayfinderD.Relationships> {

        const { data } = await api.get("/api/ontology/objects/wayfinder/relationships")

        return WayfinderD.Relationships.parse(data)
    }



    export namespace HydrateGraph {

        export const Request = z.strictObject({
            starts: References,
            links:  Link.Schema.array(),
        })
        export type Request = z.infer<typeof Request>
    }



    export async function hydrateGraph(api: AxiosInstance, request: HydrateGraph.Request): Promise<WayfinderD.Graph> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/graph", request)

        return WayfinderD.Graph.parse(data)
    }



    export namespace GetObjects {

        export const Request = z.strictObject({
            starts: References,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            items: OntologyObject.Instance.Schema.array(),
        })
        export type Response = z.infer<typeof Response>
    }



    export async function getObjects(api: AxiosInstance, request: GetObjects.Request): Promise<GetObjects.Response> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/objects", request)

        return GetObjects.Response.parse(data)
    }



    export namespace GetNeighbors {

        export const Request = z.strictObject({
            starts: References.min(1),
        })
        export type Request = z.infer<typeof Request>
    }



    export async function getNeighbors(api: AxiosInstance, request: GetNeighbors.Request): Promise<WayfinderD.Neighbors> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/neighbors", request)

        return WayfinderD.Neighbors.parse(data)
    }



    export namespace GetLinks {

        export const Request = z.strictObject({
            starts: References.min(1),
            within: References,
        })
        export type Request = z.infer<typeof Request>
    }



    export async function getLinks(api: AxiosInstance, request: GetLinks.Request): Promise<WayfinderD.Traversal> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/links", request)

        return WayfinderD.Traversal.parse(data)
    }



    export namespace GetSharedNeighbors {

        export const Request = z.strictObject({
            starts: References.min(2),
        })
        export type Request = z.infer<typeof Request>
    }



    export async function getSharedNeighbors(api: AxiosInstance, request: GetSharedNeighbors.Request): Promise<WayfinderD.Traversal> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/shared-neighbors", request)

        return WayfinderD.Traversal.parse(data)
    }



    export namespace GetShortestPaths {

        export const Request = z.strictObject({
            starts: References.length(2),
        })
        export type Request = z.infer<typeof Request>
    }



    export async function getShortestPaths(api: AxiosInstance, request: GetShortestPaths.Request): Promise<WayfinderD.Traversal> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/shortest-paths", request)

        return WayfinderD.Traversal.parse(data)
    }



    export namespace GetPaths {

        export const Request = WayfinderD.Path
        export type Request = z.infer<typeof Request>
    }



    export async function getPaths(api: AxiosInstance, request: GetPaths.Request): Promise<WayfinderD.Traversal> {

        const { data } = await api.post("/api/ontology/objects/wayfinder/paths", request)

        return WayfinderD.Traversal.parse(data)
    }
}
