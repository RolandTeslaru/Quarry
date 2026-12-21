import { z } from "zod"
import { Foundations } from "../Foundations"
import { Wayfinder } from "../Ontology/Wayfinder"
import { Graph } from "../Graph/Graph"
import { Resource } from "../Library/Resource"
import { Object as OntologyObject } from "../Ontology/Object"

export namespace Constellation {

    export type  Rid = Foundations.Rid<"constellation", "constellation">
    export const Rid = Foundations.Rid.generateSchema("constellation", "constellation")
    export const createRid = () => Foundations.Rid.create("constellation", "constellation")

    export namespace Node {

        export const Schema = Graph.Node
            .generateSchema(Foundations.Rid.generateSchema("constellation", "node"))
            .extend({
                object: OntologyObject.Reference.Schema,
            })

        export type Rid = Node["rid"]

        export const createRid = () => Foundations.Rid.create("constellation", "node") as Rid

        // A node's RID belongs to the open graph. A saved placement needs only the reference and position.
        export const Placement = Schema.omit({ rid: true })
        export type Placement = z.infer<typeof Placement>
    }
    export type Node = z.infer<typeof Node.Schema>

    export const Schema = Resource.Base.extend({
        rid:       Rid,
        type:      z.literal("constellation"),
        parentRid: Resource.Rid,
        nodes:     Node.Placement.array(),
        links:     Wayfinder.Link.array(),
        searches:  Wayfinder.Search.array(),
    })

    export namespace Meta {

        export const Schema = Constellation.Schema.omit({
            nodes:    true,
            links:    true,
            searches: true,
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export type Constellation = z.infer<typeof Constellation.Schema>
