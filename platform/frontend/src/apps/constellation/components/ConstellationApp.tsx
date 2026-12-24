import { Activity, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { type Constellation, type Graph, Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Drawer } from '@quarry/standard-ui/foundations/drawer'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { getCanvasEdges, getCanvasRid, getEdges } from '@/SDKs/ConstellationSDK/selectors'
import { ConstellationCanvas } from '@/SDKs/ConstellationSDK/ui/Canvas'
import { CanvasActions, type Traversal } from '@/SDKs/ConstellationSDK/ui/Canvas/actions'
import { useHistory } from '@/SDKs/ConstellationSDK/ui/Canvas/useHistory'
import { Selection } from '@/SDKs/ConstellationSDK/ui/Selection'
import { type OpenSearch, WayfinderPanel } from '@/SDKs/ConstellationSDK/ui/Wayfinder'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { errorMessage } from '@/SDKs/api'
import { ErrorNotice } from '@/components/ErrorNotice'
import { EdgeTypeMenu } from '@/components/Graph/EdgeTypeMenu'
import { LayoutMenu } from '@/components/Graph/LayoutMenu'
import type { Layout } from '@/components/Graph/layouts'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { Overlay } from '@/components/overlay'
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

    const { nodes, edges, edgeType, selection, isDirty } = document

    const [layout, setLayout]   = useState(0)
    const [sidebar, setSidebar] = useState(true)
    const [details, setDetails] = useState<Graph.Edge.Id | 'selection' | null>(null)

    const [open, setOpen] = useState<OpenSearch>(() => ({
        id:     0,
        search: Wayfinder.createSearch(),
    }))

    const [traversal, withTraversal] = useTask()

    const { canUndo, canRedo } = useHistory()

    const objects = useMemo(() => Object.values(nodes).map(node => node.objectRid), [nodes])
    const links   = useMemo(() => ConstellationSDK.selectors.getLinks(edges), [edges])
    const starts  = selection.map(id => nodes[id].objectRid)

    const selected = new Set(selection.map(id => getCanvasRid(nodes[id])))
    const types    = new Set(starts.map(start => Ontology.Object.getTypeRid(start)))

    const [, [inspection]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.graph({
            starts: objects,
            links,
        })],
    )

    const graph = inspection.data
    const live  = useMemo(() => getEdges(nodes, graph?.links ?? []), [nodes, graph])
    const drawn = useMemo(() => getCanvasEdges(nodes, live), [nodes, live])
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

    function arrange(layout: Layout) {
        actions.arrange(rid, layout)
        setLayout(version => version + 1)
    }

    function openSearch(search = Wayfinder.createSearch()) {
        setOpen(({ id }) => ({
            id: id + 1,
            search,
        }))
        setSidebar(true)
    }

    // The selected objects become the start of a new search.
    const searchFrom = withTraversal(async () => {
        try {
            const objectTypeRid = Ontology.Object.getTypeRid(starts[0])

            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType(objectTypeRid))
            const keys       = starts.map(start => Ontology.Object.getPrimaryKey(start))
            const filter     = Wayfinder.createKeyFilter(objectType, objectType.primaryKey, keys)

            setDetails(null)
            openSearch(Wayfinder.createSearch({
                types:   [objectTypeRid],
                filters: [{
                    ...filter,
                    on: 'object',
                }],
            }))
        }
        catch (error) {
            NotificationSDK.toast.error("Couldn't start the search", {
                description: errorMessage(error),
            })
        }
    })

    const follow = withTraversal(async (mode: Traversal) => {
        try {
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
        }
        catch (error) {
            NotificationSDK.toast.error("Couldn't follow the links", {
                description: errorMessage(error),
            })
        }
    })

    function add() {
        OntologySDK.dialogs.object.openSelector({
            actionLabel: 'Add to canvas',
            onSelect: instances => {
                actions.addMany(rid, instances.map(instance => instance.rid))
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
                        search: searchFrom,
                        follow,
                        rid,
                        starts,
                    }}
                >
                    <ConstellationCanvas
                        rid={rid}
                        connections={drawn}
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
                <App.Float.Header className='mr-surface-gap'>
                    <App.Float.Nav>
                        <App.Float.Nav.Start className='pr-3'>
                            <App.Float.Nav.Icon glyph={app.glyph} />
                            <App.Float.Nav.Rows>
                                <ResourceBreadcrumbs rid={rid} />
                            </App.Float.Nav.Rows>
                        </App.Float.Nav.Start>
                    </App.Float.Nav>

                    {/* Outside the bar, which would otherwise change width with every edit. */}
                    {isDirty && <span className='mt-surface-gap type-secondary'>Unsaved</span>}

                    <Overlay.Panel className='mt-surface-gap ml-auto grid size-(--app-nav-height) shrink-0 place-items-center'>
                        <Button
                            variant='minimal'
                            icon='panel-stats'
                            aria-label={sidebar ? 'Hide sidebar' : 'Show sidebar'}
                            aria-pressed={sidebar}
                            onClick={() => setSidebar(open => !open)}
                        />
                    </Overlay.Panel>
                </App.Float.Header>

                <div className='flex min-w-0 flex-col [grid-area:content] pointer-events-none!'>
                    <App.Float.Toolbar.Root aria-label='Canvas tools' className='pointer-events-auto'>
                        <App.Float.Toolbar.Item icon='plus' label='Add' onClick={add} />
                        <LayoutMenu disabled={!objects.length} onSelect={arrange} />
                        <App.Float.Toolbar.Group label='Undo/redo'>
                            <App.Float.Toolbar.Button
                                icon='undo'
                                label='Undo'
                                disabled={!canUndo}
                                onClick={() => ConstellationSDK.actions.history.undo(rid)}
                            />
                            <App.Float.Toolbar.Button
                                icon='redo'
                                label='Redo'
                                disabled={!canRedo}
                                onClick={() => ConstellationSDK.actions.history.redo(rid)}
                            />
                        </App.Float.Toolbar.Group>
                        <EdgeTypeMenu
                            value={edgeType}
                            disabled={!objects.length}
                            onSelect={type => actions.setEdgeType(rid, type)}
                        />
                        <App.Float.Toolbar.Item
                            icon='path-search'
                            label='Wayfinder'
                            onClick={() => setSidebar(true)}
                        />
                        <App.Float.Toolbar.Item
                            icon='group-objects'
                            label='Group'
                            disabled={selected.size < 2 || types.size > 1}
                            onClick={() => actions.group(rid, selection)}
                        />
                        <App.Float.Toolbar.Item
                            icon='trash'
                            label='Remove'
                            disabled={!selection.length}
                            onClick={remove}
                        />
                    </App.Float.Toolbar.Root>

                    {inspection.isError && (
                        <div className='pointer-events-auto self-center'>
                            <ErrorNotice error={inspection.error} />
                            <Button size='xs' icon='refresh' onClick={() => void inspection.refetch()}>Retry</Button>
                        </div>
                    )}

                    {graph && (graph.partial || links.length > graph.links.length) && (
                        <p role='status' className='surface self-center rounded-md border px-3 py-2 type-secondary'>
                            Some saved links are unavailable in the current index.
                        </p>
                    )}

                    <div ref={viewport} className='min-h-0 flex-1' hidden={!objects.length} />

                    {!objects.length && (
                        <div className='m-auto flex max-w-sm flex-col items-center gap-3 px-5 pb-12 text-center'>
                            <App.Glyph glyph={app.glyph} size={64} />
                            <h2 className='type-page-title'>Start with an object</h2>
                            <p className='text-sm text-muted-foreground'>
                                Add objects you know, or describe what you’re looking for in the Wayfinder.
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
                    <Activity mode={sidebar ? 'visible' : 'hidden'}>
                        <WayfinderPanel rid={rid} open={open} onOpen={openSearch} />
                    </Activity>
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
                            edge={edge ? drawn[edge] : undefined}
                            onSearch={searchFrom}
                            onLinked={linked}
                        />
                    )}
                </Drawer.Content>
            </Drawer.Root>
        </>
    )
}
