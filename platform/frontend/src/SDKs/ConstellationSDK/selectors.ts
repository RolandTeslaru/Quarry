import { type Constellation, Graph, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from './sdk'

import Wayfinder = Ontology.Wayfinder

type Nodes = ConstellationSDK.Document['nodes']
type Edges = ConstellationSDK.Document['edges']



export function getItemsByObject<T extends Ontology.Object.Meta>(items: Iterable<T>) {

    const byObject: Record<string, T> = {}

    for (const item of items)
        byObject[Wayfinder.key(item.object)] = item

    return byObject
}



export function getNodesByObject(nodes: Nodes) {

    const byObject: Record<string, Constellation.Node> = {}

    for (const node of Object.values(nodes))
        byObject[Wayfinder.key(node.object)] = node

    return byObject
}



// Several relationships can share a pair of endpoints on the canvas.
export function getEdges(nodes: Nodes, links: Iterable<Wayfinder.Link>): Edges {

    const byObject = getNodesByObject(nodes)
    const edges: Edges = {}

    for (const link of links) {
        const sourceRid = byObject[Wayfinder.key(link.a)].rid
        const targetRid = byObject[Wayfinder.key(link.b)].rid

        const edge: ConstellationSDK.Edge = {
            sourceRid,
            targetRid,
            type: 'floating',
            links: [],
        }

        const id = Graph.Edge.getId(edge)

        edges[id] ??= edge
        edges[id].links.push(link)
    }

    return edges
}



export const _constellationSelectors_ = {

    hasObject(nodes: Nodes, object: Ontology.Object.Reference): boolean {
        return Object.values(nodes).some(node => Wayfinder.key(node.object) === Wayfinder.key(object))
    },



    getLinks(edges: Edges): Wayfinder.Link[] {
        return Object.values(edges).flatMap(edge => edge.links)
    },



    getPlacements(nodes: Nodes): Constellation.Node.Placement[] {
        return Object.values(nodes).map(node => ({
            object:   node.object,
            position: node.position,
        }))
    },
}

export type _ConstellationSDKSelectors = typeof _constellationSelectors_
