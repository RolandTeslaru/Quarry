import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
    Background,
    ControlButton,
    Controls,
    ReactFlow,
    useEdgesState,
    useNodesInitialized,
    useNodesState,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { LineageExplorer, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { useDocumentTheme } from '@quarry/standard-ui/foundations/theme'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Empty } from '@/components/Empty'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { LineageExplorerSDK } from '../../sdk'
import { LEGENDS } from '../Legend/legends'
import { useStaleness } from '../Legend/useStaleness'
import { CanvasContextMenu } from './context-menus'
import { reconcileEdgeDrivers, reconcileNodeDrivers, type EdgeDriver } from './drivers'
import { handleKeyDown } from './keyBindings'
import type { NodeDriver } from './Node'
import { canvasProps, createCanvasCallbacks } from './props'



/** The open exploration's graph: resources you can drag, expand and remove. Edges are the Library's. */
export function LineageCanvas() {

    const navigate = useNavigate()

    const document     = LineageExplorerSDK.useDocument(d => d)
    const expandedFrom = LineageExplorerSDK.useStore(state => state.expandedFrom)

    const { nodes, edges, view, selection, appearance } = document

    const { data } = useStaleness()

    const legend    = document.legend.type
    const staleness = data?.staleness
    const isEmpty   = !Object.keys(nodes).length

    const canvas = useMemo(() => {
        const { getNodes, getEdges, getConnections } = document.selectors.canvas

        return {
            nodes:       getNodes(document),
            edges:       getEdges(document),
            connections: getConnections(document),
        }
        // Only what it's worked out from: selecting a node changes the document too.
    }, [nodes, edges, view])

    const [nodeDrivers, setNodeDrivers] = useNodesState<NodeDriver>([])
    const [edgeDrivers, setEdgeDrivers] = useEdgesState<EdgeDriver>([])

    const [callbacks] = useState(() => createCanvasCallbacks(setNodeDrivers))

    const isFitted    = useRef(false)
    const initialized = useNodesInitialized()
    const theme       = useDocumentTheme()

    // Before paint, so the canvas never shows a frame behind the document.
    useLayoutEffect(() => {
        const { objectTypes } = view

        const getData = ({ libraryResource }: LineageExplorer.Graph.Node): NodeDriver['data'] => ({
            resource: libraryResource,
            tint:     LEGENDS[legend].getTint(libraryResource, staleness),
            ui:       objectTypes[libraryResource.rid as Ontology.ObjectType.Rid]?.ui,
        })

        setNodeDrivers(drivers => reconcileNodeDrivers(drivers, canvas.nodes, selection, expandedFrom, getData))
    }, [canvas, view, selection, expandedFrom, legend, staleness, setNodeDrivers])

    useLayoutEffect(() => {
        setEdgeDrivers(drivers => reconcileEdgeDrivers(drivers, canvas.edges, canvas.connections, appearance.arrows, expandedFrom !== null))
    }, [canvas, appearance, expandedFrom, setEdgeDrivers])

    // Once, when it opens: a lineage is often wider than the screen, so later changes leave the view where it is.
    useEffect(() => {
        if (!initialized || isFitted.current)
            return

        const frame = requestAnimationFrame(() => {
            isFitted.current = true
            LineageExplorerSDK.actions.view.fit({ animate: false })
        })

        return () => cancelAnimationFrame(frame)
    }, [initialized])

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [])

    useEffect(() => {
        return () => {
            LineageExplorerSDK.runtime.reactFlow = null
        }
    }, [])

    function openResource(_event: unknown, { data: { resource } }: NodeDriver) {
        void navigate(resourceRoute(resource.type, resource.rid))
    }

    return (
        <>
            <CanvasContextMenu>
                <div className='h-full'>
                    <ReactFlow<NodeDriver, EdgeDriver>
                        ref={LineageExplorerSDK.runtime.canvas}
                        nodes={nodeDrivers}
                        edges={edgeDrivers}
                        onNodeDoubleClick={openResource}
                        colorMode={theme}
                        className={cn(
                            // React Flow's dark edges (#3e3e3e) all but vanish on our canvas.
                            `[--xy-background-color:var(--surface-board)]
                            dark:[--xy-edge-stroke:color-mix(in_srgb,var(--gray-2)_60%,transparent)]`,
                            // Around one node, it would only double the node's own box.
                            selection.length === 1 && '[&_[class*=nodesselection-rect]]:after:hidden!',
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
                                disabled={isEmpty}
                                onClick={() => LineageExplorerSDK.actions.view.fit({ animate: true })}
                            >
                                <Icon name='zoom-to-fit' />
                            </ControlButton>
                        </Controls>
                    </ReactFlow>
                </div>
            </CanvasContextMenu>

            {isEmpty && <EmptyCanvas />}
        </>
    )
}



function EmptyCanvas() {
    return (
        <div className='pointer-events-none absolute inset-0 flex items-center justify-center'>
            <div className='pointer-events-auto'>
                <Empty
                    icon='data-lineage'
                    title='Nothing on the canvas yet'
                    description='Add a resource, then expand it to see what feeds it and what it feeds.'
                    action={(
                        <Button icon='plus' onClick={() => LineageExplorerSDK.dialogs.resource.openAdd()}>
                            Add resource
                        </Button>
                    )}
                />
            </div>
        </div>
    )
}
