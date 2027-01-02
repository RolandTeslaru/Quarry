import { replaceEqualDeep } from '@tanstack/react-query'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import { getArrow } from '@/components/Graph/edges'
import { getEntrance, getHopDelay } from '@/components/Graph/slide'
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
    appearance:  Constellation.Appearance,
): NodeDriver[] {

    const { showNames, showTypes } = appearance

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
                showNames,
                showTypes,
            },
        }
    })
}



export function getEdgeDrivers(
    connections: ConstellationSDK.OpenConstellation['edges'],
    graph:       Wayfinder.Graph,
    appearance:  Constellation.Appearance,
): EdgeDriver[] {

    const { edgeType, arrows, showLinkLabels } = appearance

    const markerEnd = getArrow(arrows, { color: 'var(--muted-foreground)' })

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
        label:     showLinkLabels ? getLabel(connection) : undefined,
        data:      { type: edgeType },
        markerEnd,
    }))
}



// A driver that didn't change stays the same object, so React Flow doesn't draw it again.
export function reconcileNodeDrivers(
    previous:   NodeDriver[],
    nodes:      ConstellationSDK.OpenConstellation['nodes'],
    selection:  Graph.Node.Rid[],
    appearance: Constellation.Appearance,
    expansion:  ConstellationSDK.Expansion,
    graph:      Wayfinder.Graph | undefined,
): NodeDriver[] {

    const canvasNodes = getCanvasNodes(nodes)
    const byId        = getDriversById(previous)
    const selected    = new Set(selection)
    const delays      = getDelays(expansion)

    const drivers = getNodeDrivers(canvasNodes, graph, appearance).map(driver => {
        const id          = driver.id as Graph.Node.Rid
        const existing    = byId[id]
        const { members } = canvasNodes[id]

        return replaceEqualDeep(existing, {
            ...existing ?? (expansion[id] && getEntrance(driver.position, expansion[id].from, delays[id])),
            ...driver,
            selected: members.some(member => selected.has(member.rid)),
        })
    })

    return replaceEqualDeep(previous, drivers)
}



export function reconcileEdgeDrivers(
    previous:   EdgeDriver[],
    nodes:      ConstellationSDK.OpenConstellation['nodes'],
    details:    ConstellationSDK.State['details'],
    appearance: Constellation.Appearance,
    expansion:  ConstellationSDK.Expansion,
    graph:      Wayfinder.Graph | undefined,
): EdgeDriver[] {

    if (!graph)
        return []

    const canvasEdges = getCanvasEdges(nodes, getEdges(nodes, graph.links))
    const byId        = getDriversById(previous)
    const delays      = getDelays(expansion)

    // It waits for the later of its two ends. One between objects that were already there just appears.
    function getDelay({ source, target }: EdgeDriver) {
        const ends = [delays[source], delays[target]].filter(delay => delay !== undefined)

        return ends.length ? Math.max(...ends) : undefined
    }

    const drivers = getEdgeDrivers(canvasEdges, graph, appearance).map(driver => {
        const existing = byId[driver.id]

        return replaceEqualDeep(existing, {
            ...driver,
            selected: driver.id === details,
            data: {
                type:    appearance.edgeType,
                delayMs: existing ? existing.data?.delayMs : getDelay(driver),
            },
        })
    })

    return replaceEqualDeep(previous, drivers)
}



// How long each new node waits to set off.
function getDelays(expansion: ConstellationSDK.Expansion) {

    const hops = Object.values(expansion).reduce((count, { hop }) => Math.max(count, hop + 1), 1)

    const delays: Record<string, number | undefined> = {}

    for (const [id, { hop }] of Object.entries(expansion))
        delays[id] = getHopDelay(hop, hops)

    return delays
}



function getDriversById<Driver extends { id: string }>(drivers: Driver[]) {

    const byId: Record<string, Driver> = {}

    for (const driver of drivers)
        byId[driver.id] = driver

    return byId
}
