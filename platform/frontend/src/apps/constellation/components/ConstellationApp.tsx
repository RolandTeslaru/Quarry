import { Activity, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Drawer } from '@quarry/standard-ui/foundations/drawer'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { getEdges } from '@/SDKs/ConstellationSDK/selectors'
import { ConstellationCanvas } from '@/SDKs/ConstellationSDK/ui/Canvas'
import { CanvasActions, type Traversal } from '@/SDKs/ConstellationSDK/ui/Canvas/actions'
import { ExploreAround } from '@/SDKs/ConstellationSDK/ui/ExploreAround'
import { Selection } from '@/SDKs/ConstellationSDK/ui/Selection'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ResourceDetails } from '@/components/ResourceDetails'
import { useTask } from '@/hooks/useTask'

import Wayfinder = Ontology.Wayfinder

interface Props {
    rid: Constellation.Rid
}



export function ConstellationApp({ rid }: Props) {

    useEffect(() => {
        function onVisibilityChange() {
            if (document.visibilityState === 'hidden')
                void ConstellationSDK.actions.flush(rid)
        }

        function beforeUnload(event: BeforeUnloadEvent) {
            if (!ConstellationSDK.state.documents[rid]?.isDirty)
                return

            void ConstellationSDK.actions.flush(rid)
            event.preventDefault()
            event.returnValue = ''
        }

        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('beforeunload', beforeUnload)

        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange)
            window.removeEventListener('beforeunload', beforeUnload)
        }
    }, [rid])

    return (
        <ReactFlowProvider>
            <Workspace rid={rid} />
        </ReactFlowProvider>
    )
}



function Workspace({ rid }: Props) {

    const app      = App.useApp()
    const viewport = useRef<HTMLDivElement>(null)
    const actions  = ConstellationSDK.actions.graph
    const document = ConstellationSDK.useStore(state => state.documents[rid])

    const { nodes, edges, selection, constellation, isDirty } = document

    const [layout, setLayout]   = useState(0)
    const [sidebar, setSidebar] = useState(true)
    const [details, setDetails] = useState<Graph.Edge.Id | 'selection' | null>(null)

    const [traversal, withTraversal] = useTask()

    const objects = useMemo(() => Object.values(nodes).map(node => node.object), [nodes])
    const links   = useMemo(() => ConstellationSDK.selectors.getLinks(edges), [edges])
    const starts  = selection.map(id => nodes[id].object)

    const [, [inspection]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.graph({
            starts: objects,
            links,
        })],
    )

    const graph = inspection.data
    const live  = useMemo(() => getEdges(nodes, graph?.links ?? []), [nodes, graph])
    const edge  = details === 'selection' ? null : details

    function inspect() {
        setDetails('selection')
    }

    function linked(extend: boolean) {
        const current = new Set(selection)
        const next    = new Set<Graph.Node.Rid>()

        for (const connection of Object.values(live)) {
            if (current.has(connection.sourceRid))
                next.add(connection.targetRid)

            if (current.has(connection.targetRid))
                next.add(connection.sourceRid)
        }

        if (extend)
            for (const id of selection)
                next.add(id)

        actions.select(rid, next)
        setDetails(null)
    }

    function remove() {
        actions.remove(rid, selection)
    }

    function arrange() {
        actions.arrange(rid)
        setLayout(version => version + 1)
    }

    function explore() {
        setDetails(null)
        setSidebar(true)
    }

    const follow = withTraversal(async (mode: Traversal) => {
        const { wayfinder } = OntologySDK.query

        let result: Wayfinder.Traversal

        switch (mode) {
            case 'shortest':
                result = await OntologySDK.fetch(wayfinder.shortestPaths({ starts }))
                break

            case 'shared':
                result = await OntologySDK.fetch(wayfinder.sharedNeighbors({ starts }))
                break

            case 'canvas':
                result = await OntologySDK.fetch(wayfinder.links({
                    starts,
                    within: objects,
                }))
                break

            case 'all':
                result = await OntologySDK.fetch(wayfinder.neighbors({ starts }))
                break
        }

        const current = ConstellationSDK.state.documents[rid]

        if (selection.some(id => !current.nodes[id]))
            return

        if (result.partial) {
            NotificationSDK.toast.warning('Search limit reached. Try a more specific route.')
            return
        }

        if (!result.links.length) {
            NotificationSDK.toast.info(mode === 'shortest' ? 'No path found' : 'No links found')
            return
        }

        actions.connect(rid, result.links)
    })

    function add() {
        OntologySDK.dialogs.object.openSelector({
            actionLabel: 'Add to canvas',
            onSelect: instances => {
                actions.addMany(rid, instances.map(instance => instance.object))
            },
        })
    }

    return (
        <>
            <App.Background>
                <CanvasActions.Provider
                    value={{
                        add,
                        arrange,
                        pending: traversal.pending,
                        inspect,
                        linked,
                        remove,
                        explore,
                        follow,
                        rid,
                        starts,
                    }}
                >
                    <ConstellationCanvas
                        rid={rid}
                        connections={live}
                        graph={graph}
                        loading={inspection.isLoading}
                        viewport={viewport}
                        layout={layout}
                        edge={edge}
                        onEdge={setDetails}
                    />
                </CanvasActions.Provider>
            </App.Background>

            <App.Float.Overlay className="pr-0! [grid-template-areas:'nav_nav_right'_'left_content_right']">
                <App.Float.Nav className='mr-surface-gap'>
                    <App.Float.Nav.Start>
                        <App.Float.Nav.Icon glyph={app.glyph} />
                        <App.Float.Nav.Rows>
                            <ResourceBreadcrumbs rid={rid} />
                        </App.Float.Nav.Rows>
                        {isDirty && <span className='type-secondary'>Unsaved</span>}
                    </App.Float.Nav.Start>
                    <App.Float.Nav.End>
                        <Popover.Root>
                            <Popover.Trigger asChild>
                                <Button variant='minimal' icon='info-sign' aria-label='Constellation details' />
                            </Popover.Trigger>
                            <Popover.Content className='w-80 p-0' align='end'>
                                <ResourceDetails resource={constellation} />
                            </Popover.Content>
                        </Popover.Root>
                        <Button
                            variant='minimal'
                            icon='panel-stats'
                            aria-label={sidebar ? 'Hide sidebar' : 'Show sidebar'}
                            aria-pressed={sidebar}
                            onClick={() => setSidebar(open => !open)}
                        />
                    </App.Float.Nav.End>
                </App.Float.Nav>

                <div className='flex min-w-0 flex-col [grid-area:content] pointer-events-none!'>
                    <App.Float.Toolbar.Root aria-label='Canvas tools' className='pointer-events-auto'>
                        <App.Float.Toolbar.Item icon='plus' label='Add' onClick={add} />
                        <App.Float.Toolbar.Item
                            icon='layout-auto'
                            label='Layout'
                            disabled={!objects.length}
                            onClick={arrange}
                        />
                        <App.Float.Toolbar.Item
                            icon='graph'
                            label='Explore Around'
                            disabled={!selection.length}
                            onClick={explore}
                        />
                        <App.Float.Toolbar.Item
                            icon='trash'
                            label='Remove'
                            disabled={!selection.length}
                            onClick={remove}
                        />
                    </App.Float.Toolbar.Root>

                    {traversal.error && (
                        <div className='pointer-events-auto self-center'>
                            <ErrorNotice error={traversal.error} />
                            <Button size='xs' onClick={traversal.reset}>Dismiss</Button>
                        </div>
                    )}

                    <div ref={viewport} className='min-h-0 flex-1' hidden={!objects.length} />

                    {!objects.length && (
                        <div className='m-auto flex max-w-sm flex-col items-center gap-3 px-5 pb-12 text-center'>
                            <App.Glyph glyph={app.glyph} size={64} />
                            <h2 className='type-page-title'>Start with an object</h2>
                            <p className='text-sm text-muted-foreground'>
                                Add a starting point, then follow its relationships or find a path between two objects.
                            </p>
                            <Button
                                className='pointer-events-auto'
                                icon='plus'
                                onClick={add}
                            >
                                Add objects
                            </Button>
                        </div>
                    )}
                </div>

                <App.RightSidebar className={sidebar ? 'flex w-88 flex-col overflow-hidden' : 'hidden'}>
                    <h2 className='flex h-10 shrink-0 items-center border-b px-4 text-sm font-medium'>
                        Explore Around
                    </h2>

                    {graph && (graph.partial || links.length > graph.links.length) && (
                        <p role='status' className='border-b p-3 type-secondary'>
                            Some saved links are unavailable in the current index.
                        </p>
                    )}
                    {inspection.isPending && <Skeleton className='m-4 h-40' />}
                    {inspection.isError && (
                        <div className='px-4'>
                            <ErrorNotice error={inspection.error} />
                            <Button icon='refresh' onClick={() => void inspection.refetch()}>Retry</Button>
                        </div>
                    )}

                    {graph && (
                        <Activity mode={sidebar ? 'visible' : 'hidden'}>
                            <ExploreAround
                                key={JSON.stringify(starts)}
                                rid={rid}
                                graph={graph}
                                starts={starts}
                                follow={follow}
                                pending={traversal.pending}
                            />
                        </Activity>
                    )}
                </App.RightSidebar>
            </App.Float.Overlay>

            <Drawer.Root direction='right' autoFocus open={details !== null} onClose={() => setDetails(null)}>
                <Drawer.Content aria-describedby={undefined} className='surface-panel shadow-xl'>
                    <Drawer.Header className='flex-row items-center justify-between border-b'>
                        <Drawer.Title>{edge ? 'Relationship details' : 'Object details'}</Drawer.Title>
                        <Drawer.Close asChild>
                            <Button variant='minimal' icon='cross' aria-label='Close details' />
                        </Drawer.Close>
                    </Drawer.Header>

                    {graph && (
                        <Selection
                            rid={rid}
                            graph={graph}
                            starts={starts}
                            edge={edge ? live[edge] : undefined}
                            onExplore={explore}
                            onLinked={linked}
                        />
                    )}
                </Drawer.Content>
            </Drawer.Root>
        </>
    )
}
