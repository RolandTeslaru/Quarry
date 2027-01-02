import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
    Background,
    Controls,
    ControlButton,
    ReactFlow,
    useEdgesState,
    useNodesInitialized,
    useNodesState,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useDocumentTheme } from '@quarry/standard-ui/foundations/theme'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ConstellationSDK } from '../../sdk'
import { getGraphRequest } from '../../selectors'
import { CanvasContextMenu } from './context-menus'
import { reconcileEdgeDrivers, reconcileNodeDrivers } from './drivers'
import { handleKeyDown } from './keyBindings'
import type { NodeDriver } from './ObjectNode'
import { canvasProps, createCanvasCallbacks } from './props'
import type { EdgeDriver } from './RelationshipEdge'


// One object, so the canvas isn't worked out again on every render.
const NO_EXPANSION: ConstellationSDK.Expansion = {}



export function ConstellationCanvas() {

    const [document, details, arrangements] = ConstellationSDK.useStore(s => [
        s.document!,
        s.details,
        s.arrangements,
    ] as const)

    const { nodes, edges, selection, expansion = NO_EXPANSION, appearance } = document

    const request = useMemo(() => getGraphRequest(nodes, edges), [nodes, edges])

    const [, [{ data: graph, isLoading }]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.hydrateGraph(request)],
    )

    const [nodeDrivers, setNodeDrivers] = useNodesState<NodeDriver>([])
    const [edgeDrivers, setEdgeDrivers] = useEdgesState<EdgeDriver>([])

    const [callbacks] = useState(() => createCanvasCallbacks(setNodeDrivers))

    const initialized = useNodesInitialized()
    const theme       = useDocumentTheme()

    const selectedCount = nodeDrivers.filter(driver => driver.selected).length

    // Before paint, so the canvas never shows a frame behind the SDK. While new objects load, it keeps what it had.
    useLayoutEffect(() => {
        if (!isLoading)
            setNodeDrivers(drivers => reconcileNodeDrivers(drivers, nodes, selection, appearance, expansion, graph))
    }, [nodes, selection, appearance, expansion, graph, isLoading, setNodeDrivers])

    useLayoutEffect(() => {
        if (!isLoading)
            setEdgeDrivers(drivers => reconcileEdgeDrivers(drivers, nodes, details, appearance, expansion, graph))
    }, [nodes, details, appearance, expansion, graph, isLoading, setEdgeDrivers])

    // Fits the graph when it changes size, when it's laid out, and when the space for it does.
    useEffect(() => {
        const area = ConstellationSDK.runtime.viewport.current

        if (!area || !initialized)
            return

        let frame: number

        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() => ConstellationSDK.actions.canvas.fit())
        })

        frame = requestAnimationFrame(() => observer.observe(area))

        return () => {
            cancelAnimationFrame(frame)
            observer.disconnect()
        }
    }, [nodeDrivers.length, initialized, arrangements])

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [])

    return (
        <CanvasContextMenu>
            <div className='h-full'>
                <ReactFlow<NodeDriver, EdgeDriver>
                    ref={ConstellationSDK.runtime.canvas}
                    nodes={nodeDrivers}
                    edges={edgeDrivers}
                    colorMode={theme}
                    className={cn(
                        '[--xy-background-color:var(--surface-board)]',
                        // Around one node, it would only double the node's own box.
                        selectedCount === 1 && '[&_[class*=nodesselection-rect]]:after:hidden!',
                    )}
                    {...canvasProps}
                    {...callbacks}
                >
                    <Background />
                    <Controls
                        position='bottom-left'
                        className='ml-[calc(var(--dock-width)+1rem)]!'
                        showInteractive={false}
                        showFitView={false}
                    >
                        <ControlButton
                            aria-label='Fit graph'
                            disabled={!nodeDrivers.length}
                            onClick={() => ConstellationSDK.actions.canvas.fit()}
                        >
                            <Icon name='zoom-to-fit' />
                        </ControlButton>
                    </Controls>
                </ReactFlow>
            </div>
        </CanvasContextMenu>
    )
}
