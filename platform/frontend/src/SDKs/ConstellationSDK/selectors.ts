import { Constellation, Graph, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from './sdk'

import Link      = Ontology.Link
import Reference = Ontology.Object.Reference

type Nodes = ConstellationSDK.Document['nodes']
type Edges = ConstellationSDK.Document['edges']



export function getItemsByObject<T extends Ontology.Object.Meta>(items: Iterable<T>) {

    const byObject: Record<string, T> = {}

    for (const item of items)
        byObject[Reference.getKey(item.object)] = item

    return byObject
}



// A node's RID belongs to the open graph: a saved placement gets one here.
export function getNodes(placements: Constellation.Node.Placement[]): Nodes {

    const nodes: Nodes = {}

    for (const placement of placements) {
        const rid = Constellation.Node.createRid()

        nodes[rid] = {
            rid,
            ...placement,
        }
    }

    return nodes
}



export function getNodesByObject(nodes: Nodes) {

    const byObject: Record<string, Constellation.Node> = {}

    for (const node of Object.values(nodes))
        byObject[Reference.getKey(node.object)] = node

    return byObject
}



// Several relationships can share a pair of endpoints on the canvas.
export function getEdges(nodes: Nodes, links: Iterable<Link>): Edges {

    const byObject = getNodesByObject(nodes)
    const edges: Edges = {}

    for (const link of links) {
        const sourceRid = byObject[Reference.getKey(link.from)].rid
        const targetRid = byObject[Reference.getKey(link.to)].rid

        const edge: ConstellationSDK.Edge = {
            sourceRid,
            targetRid,
            type: 'straight',
            links: [],
        }

        const id = Graph.Edge.getId(edge)

        edges[id] ??= edge
        edges[id].links.push(link)
    }

    return edges
}



export function getCanvasRid(node: Constellation.Node): Graph.Node.Rid {
    return node.groupRid ?? node.rid
}



export function getCanvasNodes(nodes: Nodes): Record<Graph.Node.Rid, ConstellationSDK.CanvasNode> {

    const canvasNodes: Record<Graph.Node.Rid, ConstellationSDK.CanvasNode> = {}

    for (const node of Object.values(nodes)) {
        const rid = getCanvasRid(node)

        canvasNodes[rid] ??= {
            rid,
            position: node.position,
            members:  [],
        }
        canvasNodes[rid].members.push(node)
    }

    return canvasNodes
}



export function getCanvasEdges(nodes: Nodes, edges: Edges): Edges {

    const canvasEdges: Edges = {}

    for (const { links, ...edge } of Object.values(edges)) {
        const source = nodes[edge.sourceRid]
        const target = nodes[edge.targetRid]

        // A link inside a group has nothing to run between.
        if (source.groupRid && source.groupRid === target.groupRid)
            continue

        const canvasEdge: ConstellationSDK.Edge = {
            ...edge,
            sourceRid: getCanvasRid(source),
            targetRid: getCanvasRid(target),
            links:     [],
        }

        const id = Graph.Edge.getId(canvasEdge)

        canvasEdges[id] ??= canvasEdge
        canvasEdges[id].links.push(...links)
    }

    return canvasEdges
}



export const _constellationSelectors_ = {

    hasObject(nodes: Nodes, object: Reference): boolean {
        return Object.values(nodes).some(node => Reference.getKey(node.object) === Reference.getKey(object))
    },



    getLinks(edges: Edges): Link[] {
        return Object.values(edges).flatMap(edge => edge.links)
    },



    getPlacements(nodes: Nodes): Constellation.Node.Placement[] {
        return Object.values(nodes).map(node => ({
            object:   node.object,
            position: node.position,
            groupRid: node.groupRid,
        }))
    },
}

export type _ConstellationSDKSelectors = typeof _constellationSelectors_
