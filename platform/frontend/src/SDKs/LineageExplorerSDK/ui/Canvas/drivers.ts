import { replaceEqualDeep } from '@tanstack/react-query'
import type { Edge } from '@xyflow/react'
import { Graph, type LineageExplorer } from '@quarry/shared/domain'
import { getArrow } from '@/components/Graph/edges'
import { EDGE_ENTER, getEntrance } from '@/components/Graph/slide'
import type { NodeDriver } from './Node'

type ConnectionData = {
    linkTypes:       LineageExplorer.Graph.Connection['linkTypes']
    /** Its count is drawn outside its edge, so it's told how to appear. */
    countClassName?: string
}

export type LineageEdgeDriver    = Edge<{ type: Graph.Edge.Type }, 'lineage'>
export type ConnectionEdgeDriver = Edge<ConnectionData, 'connection'>

export type EdgeDriver = LineageEdgeDriver | ConnectionEdgeDriver



// A driver that didn't change stays the same object, so React Flow doesn't draw it again.
export function reconcileNodeDrivers(
    previous:     NodeDriver[],
    nodes:        LineageExplorer.Graph.Node[],
    selection:    LineageExplorer.Document['selection'],
    expandedFrom: Graph.Node['position'] | null,
    getData:      (node: LineageExplorer.Graph.Node) => NodeDriver['data'],
): NodeDriver[] {

    const byId     = getDriversById(previous)
    const selected = new Set<string>(selection)

    const drivers = nodes.map(node => {
        const { rid, position } = node
        const existing          = byId[rid]

        return replaceEqualDeep(existing, {
            ...existing ?? (expandedFrom && getEntrance(position, expandedFrom)),
            id:       rid,
            type:     'resource' as const,
            position: { ...position },
            selected: selected.has(rid),
            data:     getData(node),
        })
    })

    return replaceEqualDeep(previous, drivers)
}



export function reconcileEdgeDrivers(
    previous:    EdgeDriver[],
    edges:       LineageExplorer.Graph.Edge[],
    connections: Record<Graph.Edge.Id, LineageExplorer.Graph.Connection>,
    arrows:      Graph.Edge.Arrows,
    isExpanding: boolean,
): EdgeDriver[] {

    const byId = getDriversById(previous)

    // Kept once it's on the canvas: a class it lost would be a change to it.
    function getClassName(id: string) {
        if (byId[id])
            return byId[id].className

        return isExpanding ? EDGE_ENTER : undefined
    }

    const lineage = edges.map((edge): LineageEdgeDriver => {
        const id = Graph.Edge.getId(edge)

        return {
            id,
            source:    edge.sourceRid,
            target:    edge.targetRid,
            type:      'lineage',
            className: getClassName(id),
            data:      { type: edge.type },
            // Upstream feeds downstream.
            markerEnd:  getArrow(arrows, { width: 20, height: 20 }),
            deletable:  false,
            selectable: false,
            focusable:  false,
        }
    })

    // No arrow: the link types on one line can point either way.
    const links = Object.entries(connections).map(([id, connection]): ConnectionEdgeDriver => ({
        id,
        source:     connection.sourceRid,
        target:     connection.targetRid,
        type:       'connection',
        className:  getClassName(id),
        data: {
            linkTypes:      connection.linkTypes,
            countClassName: getClassName(id),
        },
        deletable:  false,
        selectable: false,
        focusable:  false,
    }))

    return replaceEqualDeep(previous, [...lineage, ...links])
}



function getDriversById<Driver extends { id: string }>(drivers: Driver[]) {

    const byId: Record<string, Driver> = {}

    for (const driver of drivers)
        byId[driver.id] = driver

    return byId
}
