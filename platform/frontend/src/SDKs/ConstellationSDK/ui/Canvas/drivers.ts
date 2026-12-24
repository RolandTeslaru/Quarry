import { MarkerType } from '@xyflow/react'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../../sdk'
import { getItemsByObject } from '../../selectors'
import type { NodeDriver } from './ObjectNode'
import type { EdgeDriver } from './RelationshipEdge'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop
import OObject   = Ontology.Object



// What React Flow draws for each object or group.
export function getNodeDrivers(
    canvasNodes: Record<Graph.Node.Rid, ConstellationSDK.CanvasNode>,
    graph:       Wayfinder.Graph | undefined,
): NodeDriver[] {

    const items = getItemsByObject(graph?.items ?? [])

    return Object.values(canvasNodes).map(({ rid, position, members }) => {
        const [{ objectRid, groupRid }] = members

        return {
            id:       rid,
            type:     'object',
            position: { ...position },
            data: {
                objectRid,
                type:  graph?.types[OObject.getTypeRid(objectRid)],
                title: items[objectRid]?.title,
                count: groupRid && members.length,
            },
        }
    })
}



export function getEdgeDrivers(
    connections: ConstellationSDK.Document['edges'],
    graph:       Wayfinder.Graph,
    edgeType:    Constellation['edgeType'],
): EdgeDriver[] {

    const names: Record<string, string> = {}

    for (const hop of graph.hops)
        names[Hop.getKey(hop)] = hop.name

    function getLabel(connection: ConstellationSDK.Edge) {
        const labels = new Set<string>()

        for (const link of connection.links)
            labels.add(names[Hop.getKey(Hop.getForLink(link))])

        return [...labels].join(' · ')
    }

    return Object.entries(connections).map(([id, connection]) => ({
        id,
        source:    connection.sourceRid,
        target:    connection.targetRid,
        type:      'relationship',
        deletable: false,
        label:     getLabel(connection),
        data:      { type: edgeType },
        markerEnd: {
            type:  MarkerType.ArrowClosed,
            color: 'var(--muted-foreground)',
        },
    }))
}
