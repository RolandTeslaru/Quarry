import { MarkerType } from '@xyflow/react'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../../sdk'
import { getItemsByObject } from '../../selectors'
import type { NodeDriver } from './ObjectNode'
import type { EdgeDriver } from './RelationshipEdge'

import Wayfinder = Ontology.Wayfinder



// What React Flow draws for each object or group.
export function getNodeDrivers(
    canvasNodes: Record<Graph.Node.Rid, ConstellationSDK.CanvasNode>,
    graph:       Wayfinder.Graph | undefined,
): NodeDriver[] {

    const items = getItemsByObject(graph?.items ?? [])

    return Object.values(canvasNodes).map(({ rid, position, members }) => {
        const [{ object, groupRid }] = members

        return {
            id:       rid,
            type:     'object',
            position: { ...position },
            data: {
                object,
                type:  graph?.types[object.objectTypeRid],
                title: items[Wayfinder.key(object)]?.title,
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

    for (const direction of graph.directions)
        names[Wayfinder.relationKey(direction)] = direction.name

    function getLabel(connection: ConstellationSDK.Edge) {
        const labels = new Set<string>()

        for (const link of connection.links)
            labels.add(names[Wayfinder.relationKey(Wayfinder.getDirection(link))])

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
