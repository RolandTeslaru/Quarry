import { z } from "zod"
import { Foundations } from "../Foundations"
import { Group } from "../Ontology/Group"
import { Link } from "../Ontology/Link"
import { Wayfinder } from "../Ontology/Wayfinder"
import { Graph } from "../Graph/Graph"
import { Resource } from "../Library/Resource"
import { Object as OObject } from "../Ontology/Object"

export namespace Constellation {

    export type  Rid = Foundations.Rid<"constellation", "constellation">
    export const Rid = Foundations.Rid.generateSchema("constellation", "constellation")
    export const createRid = () => Foundations.Rid.create("constellation", "constellation")

    export namespace Node {

        export const GroupRid = Graph.Node.generateRid(Group.Rid)
        export type  GroupRid = z.infer<typeof GroupRid>
        export const createGroupRid = () => Group.createRid() as GroupRid

        export const Schema = Graph.Node
            .generateSchema(Foundations.Rid.generateSchema("constellation", "node"))
            .extend({
                objectRid: OObject.Rid,
                groupRid:  GroupRid.optional(),
            })

        export type Rid = Node["rid"]

        export const createRid = () => Foundations.Rid.create("constellation", "node") as Rid

        // A node's RID belongs to the open graph, so a saved placement goes without it.
        export const Placement = Schema.omit({ rid: true })
        export type Placement = z.infer<typeof Placement>
    }
    export type Node = z.infer<typeof Node.Schema>

    // How the graph is drawn, whatever's in it.
    export namespace Appearance {

        export const Schema = z.object({
            edgeType:       Graph.Edge.Type,
            arrows:         Graph.Edge.Arrows,
            showLinkLabels: z.boolean(),
            showNames:      z.boolean(),        // under the objects
            showTypes:      z.boolean(),        // and under those, their object types
        })

        export const DEFAULT: Appearance = {
            edgeType:       "straight",
            arrows:         "filled",
            showLinkLabels: true,
            showNames:      true,
            showTypes:      false,
        }
    }
    export type Appearance = z.infer<typeof Appearance.Schema>

    export const Schema = Resource.Base.extend({
        rid:        Rid,
        type:       z.literal("constellation"),
        parentRid:  Resource.Rid,
        nodes:      Node.Placement.array(),
        links:      Link.Schema.array(),
        searches:   Wayfinder.Search.array(),
        appearance: Appearance.Schema,
    })

    export namespace Meta {

        export const Schema = Constellation.Schema.omit({
            nodes:      true,
            links:      true,
            searches:   true,
            appearance: true,
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export type Constellation = z.infer<typeof Constellation.Schema>
