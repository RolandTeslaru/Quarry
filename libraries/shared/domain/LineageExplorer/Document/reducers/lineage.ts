import type { Lineage } from "../../../Library/Lineage"
import type { Resource } from "../../../Library/Resource"
import { Graph as GraphDomain } from "../../../Graph/Graph"
import { Graph } from "../../Graph"
import type { Document } from "../index"

export interface LineageReducers {
    /** The resources read from `rid` that aren't on the canvas yet, in a column on that side of it. Set the definitions first: link types drawn as lines take no place in it. */
    addNeighbours: (
        document:  Document,
        rid:       Graph.Node.Rid,
        direction: Document.Direction,
        resources: Record<Resource.Rid, Resource.Base>,
        sizes:     GraphDomain.Document.Sizes,
    ) => void

    /** The edges among the nodes, as the Library read them. Edges are never saved, so this leaves the document clean. */
    setEdges: (document: Document, lineageEdges: Lineage.Edge[]) => void

    setDefinitions: (document: Document, definitions: Document["definitions"]) => void

    /** How every edge is drawn, now and as edges are read again. Saved with the exploration. */
    setEdgeType: (document: Document, type: Document["edgeType"]) => void

    /** Another branch, with the edges among the nodes on it. Saved with the exploration. */
    setBranch: (document: Document, branch: Document["branch"], lineageEdges: Lineage.Edge[]) => void
}

export const lineageReducers: LineageReducers = {
    addNeighbours: (d, rid, direction, resources, sizes) => {
        const added = new Set<Graph.Node.Rid>()

        for (const resource of Object.values(resources)) {
            const node = Graph.Node.createFromResource(resource, { ...d.nodes[rid].position })

            if (d.selectors.node.has(d, node.rid))
                continue

            d.reducers.node.add(d, node)
            added.add(node.rid)
        }

        const boxes = d.selectors.canvas.getNodes(d).filter(node => added.has(node.rid))

        let side: GraphDomain.Document.Side = "right"

        if (direction === "upstream")
            side = "left"

        const positions = d.selectors.layout.getColumnBeside(d, rid, side, boxes.length, sizes)

        for (const [index, box] of boxes.entries())
            box.position = positions[index]
    },

    setEdges: (d, lineageEdges) => {
        d.edges = {}

        for (const lineageEdge of lineageEdges) {
            const edge = Graph.Edge.create(lineageEdge, d.edgeType)

            d.edges[GraphDomain.Edge.getId(edge)] = edge
        }
    },

    setDefinitions: (d, definitions) => {
        d.definitions = definitions
    },

    setEdgeType: (d, type) => {
        d.edgeType = type

        for (const edge of Object.values(d.edges))
            edge.type = type

        d.isDirty = true
    },

    setBranch: (d, branch, lineageEdges) => {
        d.branch = branch
        d.reducers.lineage.setEdges(d, lineageEdges)
        d.isDirty = true
    },
}
