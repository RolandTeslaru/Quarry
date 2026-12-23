import { useEffect, useMemo } from 'react'
import { Background, Controls, ReactFlow, ReactFlowProvider, useNodesState } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { useDocumentTheme } from '@quarry/standard-ui/foundations/theme'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Overlay } from '@/components/overlay'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectCard } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectCard'
import { getCanvasEdges, getCanvasNodes, getEdges, getNodes } from '../selectors'
import { EDGE_TYPES, NODE_TYPES } from './Canvas'
import { getEdgeDrivers, getNodeDrivers } from './Canvas/drivers'

import Wayfinder = Ontology.Wayfinder

interface Props {
    constellation: Constellation
    className?:    string
}



// A saved graph to look at, inside another page: panned, zoomed and inspected, never changed.
export default function ConstellationView({ constellation, className }: Props) {

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.graph({
            starts: constellation.nodes.map(node => node.object),
            links:  constellation.links,
        })],
    )

    if (constellation.nodes.length === 0)
        return (
            <div className={cn('surface-board flex items-center justify-center', className)}>
                <NonIdealState icon='graph' description='This constellation is empty.' />
            </div>
        )

    if (request.isError)
        return <ErrorNotice error={request.error} />

    if (!request.data)
        return <Skeleton className={className} aria-label='Loading constellation' />

    return (
        <div className={cn('relative overflow-hidden', className)}>
            <ReactFlowProvider>
                <Board constellation={constellation} graph={request.data} />
            </ReactFlowProvider>
        </div>
    )
}

interface BoardProps {
    constellation: Constellation
    graph:         Wayfinder.Graph
}



function Board({ constellation, graph }: BoardProps) {

    const theme = useDocumentTheme()

    const nodes = useMemo(() => getNodes(constellation.nodes), [constellation])

    const loaded = useMemo(() => getNodeDrivers(getCanvasNodes(nodes), graph), [nodes, graph])

    const edges = useMemo(() => {
        const connections = getCanvasEdges(nodes, getEdges(nodes, graph.links))

        return getEdgeDrivers(connections, graph, constellation.edgeType)
    }, [nodes, graph, constellation.edgeType])

    // React Flow measures and selects its nodes through these changes.
    const [drivers, setDrivers, applyChanges] = useNodesState(loaded)

    useEffect(() => setDrivers(loaded), [loaded, setDrivers])

    // A group stands for many objects, so it has no card.
    const selected  = drivers.find(driver => driver.selected && !driver.data.count)
    const inspected = selected?.data.object

    const [, [details]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.objects({ starts: inspected ? [inspected] : [] })],
    )

    const [item] = details.data?.items ?? []

    function close() {
        setDrivers(drivers => drivers.map(driver => ({
            ...driver,
            selected: false,
        })))
    }

    return (
        <>
            <ReactFlow
                nodes={drivers}
                edges={edges}
                nodeTypes={NODE_TYPES}
                edgeTypes={EDGE_TYPES}
                onNodesChange={applyChanges}
                nodesDraggable={false}
                nodesConnectable={false}
                edgesFocusable={false}
                deleteKeyCode={null}
                selectionKeyCode={null}
                multiSelectionKeyCode={null}
                // The page scrolls past it. Pinching and the buttons zoom.
                zoomOnScroll={false}
                preventScrolling={false}
                fitView
                minZoom={0.1}
                maxZoom={2}
                colorMode={theme}
                className='[--xy-background-color:var(--surface-board)]'
            >
                <Background />
                <Controls position='bottom-left' showInteractive={false} />
            </ReactFlow>

            {selected && (
                <Overlay.Panel className='absolute top-2 right-2 w-72 rounded-lg p-3 shadow-md'>
                    <Button
                        variant='minimal'
                        size='icon-xs'
                        icon='cross'
                        className='absolute top-2 right-2'
                        aria-label='Close'
                        onClick={close}
                    />
                    {details.isPending && <Skeleton className='h-32' />}
                    <ErrorNotice error={details.error} />
                    {item && selected.data.type && <ObjectCard item={item} type={selected.data.type} />}
                </Overlay.Panel>
            )}
        </>
    )
}
