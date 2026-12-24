import { z } from "zod"
import { Foundations } from "../Foundations"
import { Link } from "../Ontology/Link"
import { Wayfinder } from "../Ontology/Wayfinder"
import { Graph } from "../Graph/Graph"
import { Resource } from "../Library/Resource"
import { Object as OntologyObject } from "../Ontology/Object"

export namespace Constellation {

    export type  Rid = Foundations.Rid<"constellation", "constellation">
    export const Rid = Foundations.Rid.generateSchema("constellation", "constellation")
    export const createRid = () => Foundations.Rid.create("constellation", "constellation")

    // Objects drawn as one node on the canvas: each of them names the group.
    export namespace Group {

        export const Rid = Graph.Node.generateRid(Foundations.Rid.generateSchema("constellation", "group"))
        export type  Rid = z.infer<typeof Rid>

        export const createRid = () => Foundations.Rid.create("constellation", "group") as Rid
    }

    export namespace Node {

        export const Schema = Graph.Node
            .generateSchema(Foundations.Rid.generateSchema("constellation", "node"))
            .extend({
                object:   OntologyObject.Reference.Schema,
                groupRid: Group.Rid.optional(),
            })

        export type Rid = Node["rid"]

        export const createRid = () => Foundations.Rid.create("constellation", "node") as Rid

        // A node's RID belongs to the open graph, so a saved placement goes without it.
        export const Placement = Schema.omit({ rid: true })
        export type Placement = z.infer<typeof Placement>
    }
    export type Node = z.infer<typeof Node.Schema>

    export const Schema = Resource.Base.extend({
        rid:       Rid,
        type:      z.literal("constellation"),
        parentRid: Resource.Rid,
        nodes:     Node.Placement.array(),
        links:     Link.Schema.array(),
        searches:  Wayfinder.Search.array(),
        edgeType:  Graph.Edge.Type,
    })

    export namespace Meta {

        export const Schema = Constellation.Schema.omit({
            nodes:    true,
            links:    true,
            searches: true,
            edgeType: true,
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export type Constellation = z.infer<typeof Constellation.Schema>
