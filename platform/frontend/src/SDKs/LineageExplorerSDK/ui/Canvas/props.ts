import type { Dispatch, SetStateAction } from 'react'
import { applyNodeChanges, type ReactFlowProps } from '@xyflow/react'
import type { LineageExplorer } from '@quarry/shared/domain'
import { LineageExplorerSDK } from '../../sdk'
import { ConnectionEdge } from './ConnectionEdge'
import type { EdgeDriver } from './drivers'
import { LineageEdge } from './LineageEdge'
import { ResourceNode, type NodeDriver } from './Node'

type Rid = LineageExplorer.Graph.Node.Rid

// One frozen object, so React Flow never sees new types.
export const canvasProps = Object.freeze({
    nodeTypes: {
        resource: ResourceNode,
    },
    edgeTypes: {
        lineage:    LineageEdge,
        connection: ConnectionEdge,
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
            LineageExplorerSDK.runtime.reactFlow = reactFlow
        },

        // The canvas takes every change at once. The SDK hears about the selection, and about positions once a drag stops.
        onNodesChange: (changes) => {

            const positions: Record<Rid, LineageExplorer.Graph.Node['position']> = {}

            const selected   = new Set<string>()
            const deselected = new Set<string>()

            for (const change of changes) {
                if (change.type === 'position' && !change.dragging && change.position)
                    positions[change.id as Rid] = { ...change.position }

                if (change.type === 'select' && change.selected)
                    selected.add(change.id)

                if (change.type === 'select' && !change.selected)
                    deselected.add(change.id)
            }

            setNodeDrivers(drivers => applyNodeChanges(changes, drivers))

            if (selected.size || deselected.size) {
                const selection = new Set(LineageExplorerSDK.document.selection)

                for (const id of deselected)
                    selection.delete(id as Rid)

                for (const id of selected)
                    selection.add(id as Rid)

                LineageExplorerSDK.actions.graph.select(selection)
            }

            if (Object.keys(positions).length)
                LineageExplorerSDK.actions.graph.setPositions(positions)
        },

        onNodesDelete: (nodes) => {
            LineageExplorerSDK.actions.graph.remove(nodes.map(node => node.id as Rid))
        },

        // The menu acts on the selection.
        onNodeContextMenu: (_event, node) => {
            if (!node.selected)
                LineageExplorerSDK.actions.graph.select([node.id as Rid])
        },
    } satisfies ReactFlowProps<NodeDriver, EdgeDriver>
}
