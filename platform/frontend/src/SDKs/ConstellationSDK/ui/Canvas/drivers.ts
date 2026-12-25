import { replaceEqualDeep } from '@tanstack/react-query'
import { MarkerType } from '@xyflow/react'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../../sdk'
import { getCanvasEdges, getCanvasNodes, getEdges, getItemsByObject } from '../../selectors'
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
    connections: ConstellationSDK.OpenConstellation['edges'],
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



// A driver that didn't change stays the same object, so React Flow doesn't draw it again.
export function reconcileNodeDrivers(
    previous:  NodeDriver[],
    nodes:     ConstellationSDK.OpenConstellation['nodes'],
    selection: Graph.Node.Rid[],
    graph:     Wayfinder.Graph | undefined,
): NodeDriver[] {

    const canvasNodes = getCanvasNodes(nodes)
    const byId        = getDriversById(previous)
    const selected    = new Set(selection)

    const drivers = getNodeDrivers(canvasNodes, graph).map(driver => {
        const existing    = byId[driver.id]
        const { members } = canvasNodes[driver.id as Graph.Node.Rid]

        return replaceEqualDeep(existing, {
            ...existing,
            ...driver,
            selected: members.some(member => selected.has(member.rid)),
        })
    })

    return replaceEqualDeep(previous, drivers)
}



export function reconcileEdgeDrivers(
    previous: EdgeDriver[],
    nodes:    ConstellationSDK.OpenConstellation['nodes'],
    details:  ConstellationSDK.View['details'],
    edgeType: Constellation['edgeType'],
    graph:    Wayfinder.Graph | undefined,
): EdgeDriver[] {

    if (!graph)
        return []

    const canvasEdges = getCanvasEdges(nodes, getEdges(nodes, graph.links))
    const byId        = getDriversById(previous)

    const drivers = getEdgeDrivers(canvasEdges, graph, edgeType).map(driver => replaceEqualDeep(byId[driver.id], {
        ...driver,
        selected: driver.id === details,
    }))

    return replaceEqualDeep(previous, drivers)
}



function getDriversById<Driver extends { id: string }>(drivers: Driver[]) {

    const byId: Record<string, Driver> = {}

    for (const driver of drivers)
        byId[driver.id] = driver

    return byId
}
