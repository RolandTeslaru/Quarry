import { Activity, useEffect, useMemo } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { useStore } from 'zustand'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Drawer } from '@quarry/standard-ui/foundations/drawer'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { getCanvasRid, getGraphRequest } from '@/SDKs/ConstellationSDK/selectors'
import { ConstellationCanvas } from '@/SDKs/ConstellationSDK/ui/Canvas'
import { Selection } from '@/SDKs/ConstellationSDK/ui/Selection'
import { WayfinderPanel } from '@/SDKs/ConstellationSDK/ui/Wayfinder'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { EdgeTypeMenu } from '@/components/Graph/EdgeTypeMenu'
import { LayoutMenu } from '@/components/Graph/LayoutMenu'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { Overlay } from '@/components/overlay'



export function ConstellationApp() {

    useEffect(() => {
        function onVisibilityChange() {
            if (document.visibilityState === 'hidden')
                void ConstellationSDK.actions.flush()
        }

        function beforeUnload(event: BeforeUnloadEvent) {
            if (!ConstellationSDK.state.constellation?.isDirty)
                return

            void ConstellationSDK.actions.flush()
            event.preventDefault()
            event.returnValue = ''
        }

        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('beforeunload', beforeUnload)

        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange)
            window.removeEventListener('beforeunload', beforeUnload)
        }
    }, [])

    return (
        <ReactFlowProvider>
            <Workspace />
        </ReactFlowProvider>
    )
}



function Workspace() {

    const app = App.useApp()

    const { graph: actions, history, view } = ConstellationSDK.actions

    const { meta, nodes, edges, edgeType, selection, isDirty } = ConstellationSDK.useStore(state => state.constellation!)

    const [sidebar, details] = ConstellationSDK.useStore(({ view }) => [view.sidebar, view.details] as const)

    const canUndo = useStore(ConstellationSDK.history, history => history.pastStates.length > 0)
    const canRedo = useStore(ConstellationSDK.history, history => history.futureStates.length > 0)

    const request = useMemo(() => getGraphRequest(nodes, edges), [nodes, edges])
    const isEmpty = !request.starts.length

    const selected = new Set(selection.map(id => getCanvasRid(nodes[id])))
    const types    = new Set(selection.map(id => Ontology.Object.getTypeRid(nodes[id].objectRid)))

    const [, [inspection]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.graph(request)],
    )

    const graph = inspection.data

    return (
        <>
            <App.Background>
                <ConstellationCanvas />
            </App.Background>

            <App.Float.Overlay className="pr-0! [grid-template-areas:'nav_nav_right'_'left_content_right']">
                <App.Float.Header className='mr-surface-gap'>
                    <App.Float.Nav>
                        <App.Float.Nav.Start className='pr-3'>
                            <App.Float.Nav.Icon glyph={app.glyph} />
                            <App.Float.Nav.Rows>
                                <ResourceBreadcrumbs rid={meta.rid} />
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
                            onClick={() => view.setSidebar(!sidebar)}
                        />
                    </Overlay.Panel>
                </App.Float.Header>

                <div className='flex min-w-0 flex-col [grid-area:content] pointer-events-none!'>
                    <App.Float.Toolbar.Root aria-label='Canvas tools' className='pointer-events-auto'>
                        <App.Float.Toolbar.Item
                            icon='plus'
                            label='Add'
                            onClick={() => ConstellationSDK.dialogs.object.openSelector()}
                        />
                        <LayoutMenu disabled={isEmpty} onSelect={layout => actions.arrange(layout)} />
                        <App.Float.Toolbar.Group label='Undo/redo'>
                            <App.Float.Toolbar.Button
                                icon='undo'
                                label='Undo'
                                disabled={!canUndo}
                                onClick={() => history.undo()}
                            />
                            <App.Float.Toolbar.Button
                                icon='redo'
                                label='Redo'
                                disabled={!canRedo}
                                onClick={() => history.redo()}
                            />
                        </App.Float.Toolbar.Group>
                        <EdgeTypeMenu
                            value={edgeType}
                            disabled={isEmpty}
                            onSelect={type => actions.setEdgeType(type)}
                        />
                        <App.Float.Toolbar.Item
                            icon='path-search'
                            label='Wayfinder'
                            onClick={() => view.setSidebar(true)}
                        />
                        <App.Float.Toolbar.Item
                            icon='group-objects'
                            label='Group'
                            disabled={selected.size < 2 || types.size > 1}
                            onClick={() => actions.group(selection)}
                        />
                        <App.Float.Toolbar.Item
                            icon='trash'
                            label='Remove'
                            disabled={!selection.length}
                            onClick={() => actions.remove(selection)}
                        />
                    </App.Float.Toolbar.Root>

                    {inspection.isError && (
                        <div className='pointer-events-auto self-center'>
                            <ErrorNotice error={inspection.error} />
                            <Button size='xs' icon='refresh' onClick={() => void inspection.refetch()}>Retry</Button>
                        </div>
                    )}

                    {graph && (graph.partial || request.links.length > graph.links.length) && (
                        <p role='status' className='surface self-center rounded-md border px-3 py-2 type-secondary'>
                            Some saved links are unavailable in the current index.
                        </p>
                    )}

                    <div ref={ConstellationSDK.runtime.viewport} className='min-h-0 flex-1' hidden={isEmpty} />

                    {isEmpty && (
                        <div className='m-auto flex max-w-sm flex-col items-center gap-3 px-5 pb-12 text-center'>
                            <App.Glyph glyph={app.glyph} size={64} />
                            <h2 className='type-page-title'>Start with an object</h2>
                            <p className='text-sm text-muted-foreground'>
                                Add objects you know, or describe what you’re looking for in the Wayfinder.
                            </p>
                            <Button
                                className='pointer-events-auto'
                                icon='plus'
                                onClick={() => ConstellationSDK.dialogs.object.openSelector()}
                            >
                                Add objects
                            </Button>
                        </div>
                    )}
                </div>

                <App.RightSidebar className={sidebar ? 'flex w-88 flex-col overflow-hidden' : 'hidden'}>
                    <Activity mode={sidebar ? 'visible' : 'hidden'}>
                        <WayfinderPanel />
                    </Activity>
                </App.RightSidebar>
            </App.Float.Overlay>

            <Drawer.Root direction='right' autoFocus open={details !== null} onClose={() => view.setDetails(null)}>
                <Drawer.Content aria-describedby={undefined} className='surface-panel shadow-xl'>
                    <Drawer.Header className='flex-row items-center justify-between border-b'>
                        <Drawer.Title>{details && details !== 'selection' ? 'Relationship details' : 'Object details'}</Drawer.Title>
                        <Drawer.Close asChild>
                            <Button variant='minimal' icon='cross' aria-label='Close details' />
                        </Drawer.Close>
                    </Drawer.Header>

                    {graph && <Selection graph={graph} />}
                </Drawer.Content>
            </Drawer.Root>
        </>
    )
}
