import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import {
    Background,
    Controls,
    ControlButton,
    getViewportForBounds,
    MarkerType,
    ReactFlow,
    useNodesInitialized,
    useNodesState,
    useReactFlow,
    type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import { useDocumentTheme } from '@quarry/standard-ui/foundations/theme'
import { Icon } from '@quarry/standard-ui/icons'
import { ConstellationSDK } from '../../sdk'
import { getCanvasNodes, getItemsByObject } from '../../selectors'
import { CanvasMenu, type MenuTarget } from './CanvasMenu'
import { useExpansion } from './useExpansion'
import { ObjectNode, type NodeDriver } from './ObjectNode'
import { RelationshipEdge, type EdgeDriver } from './RelationshipEdge'

import Wayfinder = Ontology.Wayfinder

const NODE_TYPES = { object: ObjectNode }
const EDGE_TYPES = { relationship: RelationshipEdge }
const FIT_DURATION_MS = 300

interface Props {
    rid        : Constellation.Rid
    graph?     : Wayfinder.Graph
    connections: ConstellationSDK.Document['edges']
    loading    : boolean
    viewport   : RefObject<HTMLDivElement | null>
    layout     : number
    edge       : Graph.Edge.Id | null
    onEdge     : (id: Graph.Edge.Id) => void
}



export function ConstellationCanvas({ rid, graph, connections, loading, viewport, layout, edge, onEdge }: Props) {

    const { nodes, selection, expansion, edgeType } = ConstellationSDK.useStore(state => state.documents[rid])

    const canvasNodes = useMemo(() => getCanvasNodes(nodes), [nodes])

    const [drivers, setDrivers, applyChanges] = useNodesState<NodeDriver>([])
    const [edges, setEdges]                   = useState<EdgeDriver[]>([])
    const [target, setTarget]                 = useState<MenuTarget>('canvas')

    const visible     = useExpansion(drivers, expansion, !loading)
    const flow        = useReactFlow<NodeDriver>()
    const initialized = useNodesInitialized()
    const theme       = useDocumentTheme()

    const fit = useCallback(() => {
        if (!viewport.current || !initialized)
            return

        // Fit to the destinations, even when React Flow is still drawing the nodes at their origins.
        const area = viewport.current
        const { nodes, expansion } = ConstellationSDK.state.documents[rid]
        const canvasNodes = getCanvasNodes(nodes)

        const destinations = flow.getNodes().map(node => {
            const id = node.id as Graph.Node.Rid

            if (!expansion?.[id])
                return node

            const internal = flow.getInternalNode(id)
            const position = canvasNodes[id]?.position

            if (!internal || !position)
                return node

            return {
                ...internal,
                internals: {
                    ...internal.internals,
                    positionAbsolute: position,
                },
            }
        })

        const bounds = flow.getNodesBounds(destinations)
        const view   = getViewportForBounds(bounds, area.clientWidth, area.clientHeight, 0.1, 1.15, 0.16)
        const animate = expansion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

        void flow.setViewport({
            x:    view.x + area.offsetLeft,
            y:    view.y + area.offsetTop,
            zoom: view.zoom,
        }, {
            duration: animate ? FIT_DURATION_MS : 0,
        })
    }, [flow, initialized, viewport, rid])

    useLayoutEffect(() => {
        if (loading)
            return

        const selected = new Set(selection)
        const items    = getItemsByObject(graph?.items ?? [])

        setDrivers(previous => {
            const byId: Record<string, NodeDriver> = {}

            for (const driver of previous)
                byId[driver.id] = driver

            return Object.values(canvasNodes).map(({ rid, position, members }) => {
                const [{ object, groupRid }] = members

                return {
                    ...byId[rid],
                    id:       rid,
                    type:     'object',
                    position: { ...position },
                    selected: members.some(member => selected.has(member.rid)),
                    data: {
                        object,
                        type:  graph?.types[object.objectTypeRid],
                        title: items[Wayfinder.key(object)]?.title,
                        count: groupRid && members.length,
                    },
                }
            })
        })
    }, [canvasNodes, selection, graph, loading, setDrivers])

    useLayoutEffect(() => {
        if (loading)
            return

        if (!graph) {
            setEdges([])
            return
        }

        const names: Record<string, string> = {}

        for (const direction of graph.directions)
            names[Wayfinder.relationKey(direction)] = direction.name

        function getLabel(connection: ConstellationSDK.Edge) {
            const labels = new Set<string>()

            for (const link of connection.links)
                labels.add(names[Wayfinder.relationKey(Wayfinder.getDirection(link))])

            return [...labels].join(' · ')
        }

        setEdges(Object.entries(connections).map(([id, connection]): EdgeDriver => ({
            id,
            source:    connection.sourceRid,
            target:    connection.targetRid,
            type:      'relationship',
            selected:  id === edge,
            deletable: false,
            label:     getLabel(connection),
            data:      { type: edgeType },
            markerEnd: {
                type:  MarkerType.ArrowClosed,
                color: 'var(--muted-foreground)',
            },
        })))
    }, [graph, connections, edge, edgeType, loading])

    useEffect(() => {
        if (!viewport.current || !drivers.length)
            return

        let frame: number

        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(fit)
        })

        const area = viewport.current
        frame = requestAnimationFrame(() => observer.observe(area))

        return () => {
            cancelAnimationFrame(frame)
            observer.disconnect()
        }
    }, [drivers.length, fit, layout, viewport])

    // A group stands for every object in it.
    function getMemberRids(driverIds: string[]) {
        return driverIds.flatMap(id => canvasNodes[id as Graph.Node.Rid].members.map(member => member.rid))
    }

    function changeNodes(changes: NodeChange<NodeDriver>[]) {

        applyChanges(changes)

        const positions: Record<Graph.Node.Rid, Graph.Node['position']> = {}
        const selected = new Set(selection)
        let changed = false

        for (const change of changes) {
            if (change.type === 'position' && !change.dragging && change.position)
                positions[change.id as Graph.Node.Rid] = { ...change.position }

            if (change.type === 'select') {
                changed = true

                for (const id of getMemberRids([change.id])) {
                    if (change.selected)
                        selected.add(id)
                    else
                        selected.delete(id)
                }
            }
        }

        if (changed)
            ConstellationSDK.actions.graph.select(rid, selected)

        if (Object.keys(positions).length)
            ConstellationSDK.actions.graph.setPositions(rid, positions)
    }

    function removeNodes(removed: NodeDriver[]) {
        ConstellationSDK.actions.graph.remove(rid, getMemberRids(removed.map(node => node.id)))
    }

    function targetNode(_event: unknown, node: NodeDriver) {
        if (!node.selected)
            ConstellationSDK.actions.graph.select(rid, getMemberRids([node.id]))

        setTarget('selection')
    }

    return (
        <CanvasMenu target={target} connections={connections} fit={fit} inspect={onEdge}>
            <div className='h-full'>
                <ReactFlow<NodeDriver, EdgeDriver>
                    nodes={visible}
                    edges={edges}
                    nodeTypes={NODE_TYPES}
                    edgeTypes={EDGE_TYPES}
                    onNodesChange={changeNodes}
                    onNodesDelete={removeNodes}
                    onNodeContextMenu={targetNode}
                    onSelectionContextMenu={() => setTarget('selection')}
                    onPaneContextMenu={() => setTarget('canvas')}
                    onEdgeContextMenu={(_, current) => setTarget(current.id as Graph.Edge.Id)}
                    onEdgeClick={(_, current) => onEdge(current.id as Graph.Edge.Id)}
                    nodesConnectable={false}
                    edgesReconnectable={false}
                    deleteKeyCode={['Backspace', 'Delete']}
                    multiSelectionKeyCode={['Meta', 'Control']}
                    minZoom={0.1}
                    colorMode={theme}
                    className='[--xy-background-color:var(--surface-board)]'
                >
                    <Background />
                    <Controls
                        position='bottom-left'
                        className='ml-[calc(var(--shell-sidebar-width)+1rem)]!'
                        showInteractive={false}
                        showFitView={false}
                    >
                        <ControlButton onClick={fit} aria-label='Fit graph' disabled={!drivers.length}>
                            <Icon name='zoom-to-fit' />
                        </ControlButton>
                    </Controls>
                </ReactFlow>
            </div>
        </CanvasMenu>
    )
}
