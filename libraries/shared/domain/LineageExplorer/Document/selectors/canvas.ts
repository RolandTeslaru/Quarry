import { Graph as GraphDomain } from "../../../Graph/Graph"
import { Graph } from "../../Graph"
import type { Document } from "../index"

export interface CanvasSelectors {
    /** What's drawn as a box: every node, except a link type with both its object types on the canvas. */
    getNodes: (document: Document) => Graph.Node[]

    /** The lineage among those boxes. */
    getEdges: (document: Document) => Graph.Edge[]

    /** The other link types: a line between each two object types they join, whichever way they point. */
    getConnections: (document: Document) => Record<GraphDomain.Edge.Id, Graph.Connection>
}

export const canvasSelectors: CanvasSelectors = {
    getNodes: (d) => Object.values(d.nodes).filter(node => !isConnection(d, node.rid)),

    getEdges: (d) => Object.values(d.edges).filter(({ sourceRid, targetRid }) =>
        !isConnection(d, sourceRid) && !isConnection(d, targetRid),
    ),

    getConnections: (d) => {
        const connections: Record<GraphDomain.Edge.Id, Graph.Connection> = {}

        for (const linkType of Object.values(d.definitions.linkTypes)) {
            if (!isConnection(d, Graph.Node.getRid(linkType.rid)))
                continue

            const { from, to } = linkType.sides

            const [sourceRid, targetRid] = [from, to].map(side => Graph.Node.getRid(side.objectTypeRid)).sort()

            const id = GraphDomain.Edge.getId({ sourceRid, targetRid, type: "straight" })

            connections[id] ??= {
                sourceRid,
                targetRid,
                type:      "straight",
                linkTypes: [],
            }

            connections[id].linkTypes.push(linkType)
        }

        return connections
    },
}

function isConnection(d: Document, rid: Graph.Node.Rid): boolean {
    const linkType = d.definitions.linkTypes[rid]

    if (!linkType || !(rid in d.nodes))
        return false

    const { from, to } = linkType.sides

    return from.objectTypeRid in d.nodes && to.objectTypeRid in d.nodes
}
