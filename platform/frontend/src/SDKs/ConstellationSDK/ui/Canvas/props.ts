import type { Dispatch, SetStateAction } from 'react'
import { applyNodeChanges, type ReactFlowProps } from '@xyflow/react'
import type { Graph } from '@quarry/shared/domain'
import { ConstellationSDK } from '../../sdk'
import { getCanvasRid } from '../../selectors'
import { ObjectNode, type NodeDriver } from './ObjectNode'
import { RelationshipEdge, type EdgeDriver } from './RelationshipEdge'

// One frozen object, so React Flow never sees new types.
export const canvasProps = Object.freeze({
    nodeTypes: {
        object: ObjectNode,
    },
    edgeTypes: {
        relationship: RelationshipEdge,
    },
    nodesConnectable:      false,
    edgesReconnectable:    false,
    deleteKeyCode:         ['Backspace', 'Delete'],
    multiSelectionKeyCode: ['Meta', 'Control'],
    minZoom:               0.1,
} satisfies ReactFlowProps<NodeDriver, EdgeDriver>)



export function createCanvasCallbacks(setNodeDrivers: Dispatch<SetStateAction<NodeDriver[]>>) {
    return {

        onInit: (reactFlow) => {
            ConstellationSDK.runtime.reactFlow = reactFlow
        },

        // The canvas takes every change at once. The SDK hears about the selection, and about positions once a drag stops.
        onNodesChange: (changes) => {

            const positions: Record<Graph.Node.Rid, Graph.Node['position']> = {}

            const selected   = new Set<string>()
            const deselected = new Set<string>()

            for (const change of changes) {
                if (change.type === 'position' && !change.dragging && change.position)
                    positions[change.id as Graph.Node.Rid] = { ...change.position }

                if (change.type === 'select' && change.selected)
                    selected.add(change.id)

                if (change.type === 'select' && !change.selected)
                    deselected.add(change.id)
            }

            setNodeDrivers(drivers => applyNodeChanges(changes, drivers))

            if (selected.size || deselected.size) {
                const selection = new Set(ConstellationSDK.state.constellation!.selection)

                for (const rid of getMemberRids(deselected))
                    selection.delete(rid)

                for (const rid of getMemberRids(selected))
                    selection.add(rid)

                ConstellationSDK.actions.graph.select(selection)
            }

            if (Object.keys(positions).length)
                ConstellationSDK.actions.graph.setPositions(positions)
        },

        onNodesDelete: (nodes) => {
            const ids = new Set(nodes.map(node => node.id))

            ConstellationSDK.actions.graph.remove(getMemberRids(ids))
        },

        onNodeDoubleClick: (_event, node) => {
            ConstellationSDK.actions.graph.select(getMemberRids(new Set([node.id])))
            ConstellationSDK.actions.view.setDetails('selection')
        },

        // The menu acts on the selection.
        onNodeContextMenu: (_event, node) => {
            if (!node.selected)
                ConstellationSDK.actions.graph.select(getMemberRids(new Set([node.id])))
        },

        onEdgeClick: (_event, edge) => {
            ConstellationSDK.actions.view.setDetails(edge.id as Graph.Edge.Id)
        },
    } satisfies ReactFlowProps<NodeDriver, EdgeDriver>
}



// A group on the canvas stands for every object in it.
function getMemberRids(canvasRids: Set<string>) {

    const { nodes } = ConstellationSDK.state.constellation!

    return Object.values(nodes)
        .filter(node => canvasRids.has(getCanvasRid(node)))
        .map(node => node.rid)
}
