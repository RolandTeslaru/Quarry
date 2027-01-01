import { Constellation, Graph, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../sdk'
import { wayfinderSelectors } from './wayfinder'

import Link    = Ontology.Link
import OObject = Ontology.Object

type Nodes = ConstellationSDK.OpenConstellation['nodes']
type Edges = ConstellationSDK.OpenConstellation['edges']



export function getItemsByObject<T extends OObject.Meta>(items: Iterable<T>) {

    const byObject: Record<OObject.Rid, T> = {}

    for (const item of items)
        byObject[item.rid] = item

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

    const byObject: Record<OObject.Rid, Constellation.Node> = {}

    for (const node of Object.values(nodes))
        byObject[node.objectRid] = node

    return byObject
}



// Several relationships can share a pair of endpoints on the canvas.
export function getEdges(nodes: Nodes, links: Iterable<Link>): Edges {

    const byObject = getNodesByObject(nodes)
    const edges: Edges = {}

    for (const link of links) {
        const sourceRid = byObject[link.from].rid
        const targetRid = byObject[link.to].rid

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



// What the server is asked about the open graph: its objects, and which of its links still exist.
export function getGraphRequest(nodes: Nodes, edges: Edges): Ontology.API.Wayfinder.HydrateGraph.Request {
    return {
        starts: Object.values(nodes).map(node => node.objectRid),
        links:  _constellationSelectors_.getLinks(edges),
    }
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

    wayfinder: wayfinderSelectors,



    getSelectedObjects({ nodes, selection }: ConstellationSDK.OpenConstellation): OObject.Rid[] {
        return selection.map(id => nodes[id].objectRid)
    },



    getLinks(edges: Edges): Link[] {
        return Object.values(edges).flatMap(edge => edge.links)
    },



    getPlacements(nodes: Nodes): Constellation.Node.Placement[] {
        return Object.values(nodes).map(node => ({
            objectRid: node.objectRid,
            position:  node.position,
            groupRid:  node.groupRid,
        }))
    },
}

export type _ConstellationSDKSelectors = typeof _constellationSelectors_
