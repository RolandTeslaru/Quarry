import { useLayoutEffect, useMemo, useState } from 'react'
import { Background, Controls, ReactFlow, useNodesState, type FitViewOptions, type ReactFlowInstance } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Architecture } from '@quarry/shared/domain'
import { readTheme } from '@/routes/shell.layout/components/preferences'
import { ArchitectureSDK } from '../../sdk'
import {
    applyFocus,
    createReferenceDrivers,
    createTableDrivers,
    getMarkers,
    getNeighbours,
    getVisible,
} from './drivers'
import { LAYOUTS } from './layouts'
import { ReferenceEdge, type ReferenceEdgeDriver } from './ReferenceEdge'
import { TableNode, type TableNodeDriver } from './TableNode'

const MIN_ZOOM = 0.05

// The canvas runs under the floating nav and toolbar (top) and the schema list (right): fit inside them.
const FIT_VIEW_OPTIONS = {
    padding: {
        top:    '110px',
        right:  '280px',
        bottom: '40px',
        left:   '40px',
    },
    duration: 200,
} satisfies FitViewOptions

// Module-level, so React Flow never sees a new object.
const NODE_TYPES = {
    table: TableNode,
}

const EDGE_TYPES = {
    reference: ReferenceEdge,
}

interface Props {
    schemaMap: Architecture.SchemaMap
}

/** The database's tables and references. Click a table to bring out what it references and what references it. */
export function SchemaMapCanvas({ schemaMap }: Props) {
    const [layout, spacing, isMoving, hiddenSchemas, hiddenKinds, focusedTable] = ArchitectureSDK.useStore(state => [
        state.layout,
        state.spacing,
        state.isMoving,
        state.hiddenSchemas,
        state.hiddenKinds,
        state.focusedTable,
    ])

    const [reactFlow, setReactFlow] = useState<ReactFlowInstance<TableNodeDriver, ReferenceEdgeDriver> | null>(null)
    const [drivers, setDrivers, onNodesChange] = useNodesState<TableNodeDriver>([])

    const visible = useMemo(
        () => getVisible(schemaMap, hiddenSchemas, hiddenKinds),
        [schemaMap, hiddenSchemas, hiddenKinds],
    )
    const markers = useMemo(() => getMarkers(schemaMap), [schemaMap])

    // Every table goes where the layout puts it whenever the layout, its spacing or what's shown changes; drags last until then.
    useLayoutEffect(() => {
        const positions = LAYOUTS[layout].arrange(visible.tables, visible.references, spacing)

        setDrivers(createTableDrivers(visible.tables, positions, markers))
    }, [layout, spacing, visible, markers, setDrivers])

    useLayoutEffect(() => {
        requestAnimationFrame(() => {
            void reactFlow?.fitView(FIT_VIEW_OPTIONS)
        })
    }, [reactFlow, layout, spacing, visible])

    const neighbours = useMemo(
        () => getNeighbours(focusedTable, visible.references),
        [focusedTable, visible.references],
    )
    const nodes = useMemo(() => applyFocus(drivers, neighbours), [drivers, neighbours])
    const edges = useMemo(
        () => createReferenceDrivers(visible.references, drivers, focusedTable, isMoving),
        [visible.references, drivers, focusedTable, isMoving],
    )

    return (
        <ReactFlow<TableNodeDriver, ReferenceEdgeDriver>
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={onNodesChange}
            onInit={setReactFlow}
            onNodeClick={(_event, driver) => ArchitectureSDK.actions.schemaMap.focus(driver.id)}
            onPaneClick={() => ArchitectureSDK.actions.schemaMap.focus(null)}
            nodesConnectable={false}
            edgesReconnectable={false}
            minZoom={MIN_ZOOM}
            colorMode={readTheme()}
            fitView
            fitViewOptions={FIT_VIEW_OPTIONS}
        >
            <Background />
            {/* Bottom right: the bottom left is under the shell's sidebar. */}
            <Controls position='bottom-right' showInteractive={false} />
        </ReactFlow>
    )
}
