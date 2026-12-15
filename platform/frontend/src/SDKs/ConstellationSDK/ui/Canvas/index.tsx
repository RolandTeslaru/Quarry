import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { keepPreviousData } from '@tanstack/react-query'
import {
    Background,
    Controls,
    ReactFlow,
    useNodesState,
    type NodeChange,
    type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Constellation, Graph } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { readTheme } from '@/routes/shell.layout/components/preferences'
import { ConstellationSDK } from '../../sdk'
import { ObjectNode, type NodeDriver } from './ObjectNode'

const NODE_TYPES = { object: ObjectNode }

const FIT_OPTIONS = {
    maxZoom: 1,
    padding: 0.3,
}

interface Props {
    rid: Constellation.Rid
}



export function ConstellationCanvas({ rid }: Props) {

    const nodes = ConstellationSDK.useStore(state => state.documents[rid].nodes)

    const typeRids = useMemo(() => ConstellationSDK.selectors.getObjectTypeRids(nodes), [nodes])
    const isEmpty  = typeRids.length === 0

    const [, [typesRequest]] = OntologySDK.useWith(
        () => null,
        query => [{
            ...query.objectTypeMetasByRid(typeRids),
            enabled:         !isEmpty,
            placeholderData: keepPreviousData,
        }],
    )

    const [flow, setFlow] = useState<ReactFlowInstance<NodeDriver> | null>(null)
    const [drivers, setDrivers, applyChanges] = useNodesState<NodeDriver>([])

    const types   = typesRequest.data
    const loading = typesRequest.isPending || typesRequest.isPlaceholderData

    useLayoutEffect(() => {
        setDrivers(current => {
            const previous: Record<string, NodeDriver> = {}

            for (const driver of current)
                previous[driver.id] = driver

            return Object.values(nodes).map(node => {
                const driver     = previous[node.rid]
                const objectType = types?.[node.object.objectTypeRid]
                const pending    = loading && !objectType

                if (driver && driver.data.objectType === objectType && driver.data.loading === pending)
                    return driver

                return {
                    ...driver,
                    id:       node.rid,
                    type:     'object',
                    position: driver?.position ?? { ...node.position },
                    data:     {
                        object:  node.object,
                        objectType,
                        loading: pending,
                    },
                }
            })
        })
    }, [nodes, types, loading, setDrivers])

    useEffect(() => {
        if (flow && drivers.length > 0)
            void flow.fitView(FIT_OPTIONS)
    }, [flow, drivers.length])

    function changeNodes(changes: NodeChange<NodeDriver>[]) {

        applyChanges(changes)

        const positions: Record<Graph.Node.Rid, Graph.Node['position']> = {}

        for (const change of changes) {
            if (change.type === 'position' && !change.dragging && change.position)
                positions[change.id as Graph.Node.Rid] = { ...change.position }
        }

        if (Object.keys(positions).length > 0)
            ConstellationSDK.actions.graph.setPositions(rid, positions)
    }

    function removeNodes(removed: NodeDriver[]) {
        const nodeRids = new Set<Graph.Node.Rid>()

        for (const node of removed)
            nodeRids.add(node.id as Graph.Node.Rid)

        ConstellationSDK.actions.graph.remove(rid, nodeRids)
    }

    function addObject() {
        ConstellationSDK.dialogs.object.openAdd({ rid })
    }

    return (
        <>
            <ReactFlow<NodeDriver>
                nodes={drivers}
                nodeTypes={NODE_TYPES}
                onInit={setFlow}
                onNodesChange={changeNodes}
                onNodesDelete={removeNodes}
                nodesConnectable={false}
                deleteKeyCode={['Backspace', 'Delete']}
                colorMode={readTheme()}
                fitViewOptions={FIT_OPTIONS}
            >
                <Background />
                <Controls position='bottom-right' showInteractive={false} showFitView={drivers.length > 0} />
            </ReactFlow>

            {isEmpty && (
                <div className='pointer-events-none absolute inset-0 grid place-items-center'>
                    <div className='pointer-events-auto'>
                        <Empty
                            icon='graph'
                            title='Add your first object'
                            description='Choose an object type and enter its primary key.'
                            action={(
                                <Button icon='plus' onClick={addObject}>
                                    Add object
                                </Button>
                            )}
                        />
                    </div>
                </div>
            )}

            {typesRequest.isError && (
                <div className='absolute inset-x-0 bottom-6 mx-auto w-fit'>
                    <ErrorNotice error={typesRequest.error} />
                    <Button icon='refresh' onClick={() => void typesRequest.refetch()}>
                        Retry loading object types
                    </Button>
                </div>
            )}
        </>
    )
}
