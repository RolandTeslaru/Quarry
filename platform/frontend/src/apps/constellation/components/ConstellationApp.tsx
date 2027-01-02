import { Activity, useEffect, useMemo } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Drawer } from '@quarry/standard-ui/foundations/drawer'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { getGraphRequest } from '@/SDKs/ConstellationSDK/selectors'
import { ConstellationCanvas } from '@/SDKs/ConstellationSDK/ui/Canvas'
import { Selection } from '@/SDKs/ConstellationSDK/ui/Selection'
import { ConstellationToolbar } from '@/SDKs/ConstellationSDK/ui/Toolbar'
import { WayfinderPanel } from '@/SDKs/ConstellationSDK/ui/Wayfinder'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { Overlay } from '@/components/overlay'



export function ConstellationApp() {

    useEffect(() => {
        function onVisibilityChange() {
            if (document.visibilityState === 'hidden')
                void ConstellationSDK.actions.flush()
        }

        function beforeUnload(event: BeforeUnloadEvent) {
            if (!ConstellationSDK.state.document?.isDirty)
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

    const { actions } = ConstellationSDK

    const [document, rightSidebarOpen, details] = ConstellationSDK.useStore(s => [
        s.document!,
        s.rightSidebarOpen,
        s.details,
    ] as const)

    const { meta, nodes, edges, isDirty } = document

    const request = useMemo(() => getGraphRequest(nodes, edges), [nodes, edges])
    const isEmpty = !request.starts.length

    const [, [inspection]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.hydrateGraph(request)],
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
                        <App.Float.Nav.Start>
                            <App.Float.Nav.Icon glyph={app.glyph} />
                            {/* Its folders go when the tools need the room. */}
                            <App.Float.Nav.Rows className='@max-[66rem]/header:[&_li:not(:last-child)]:hidden'>
                                <ResourceBreadcrumbs rid={meta.rid} />
                            </App.Float.Nav.Rows>
                        </App.Float.Nav.Start>

                        <ConstellationToolbar />
                    </App.Float.Nav>

                    {/* Outside the bar, which would otherwise change width with every edit. */}
                    {isDirty && <span className='mt-surface-gap type-secondary'>Unsaved</span>}

                    <Overlay.Panel className='mt-surface-gap ml-auto grid size-(--app-nav-height) shrink-0 place-items-center'>
                        <Button
                            variant='minimal'
                            icon='panel-stats'
                            aria-label={rightSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
                            aria-pressed={rightSidebarOpen}
                            onClick={actions.toggleRightSidebar}
                        />
                    </Overlay.Panel>
                </App.Float.Header>

                <div className='flex min-w-0 flex-col [grid-area:content] pointer-events-none!'>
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

                <App.RightSidebar className={rightSidebarOpen ? 'flex w-88 flex-col overflow-hidden' : 'hidden'}>
                    <Activity mode={rightSidebarOpen ? 'visible' : 'hidden'}>
                        <WayfinderPanel />
                    </Activity>
                </App.RightSidebar>
            </App.Float.Overlay>

            {/* Dragging selects text: without a handle, `handleOnly` keeps the drawer still. */}
            <Drawer.Root direction='right' handleOnly autoFocus open={details !== null} onClose={() => actions.setDetails(null)}>
                <Drawer.Content
                    aria-describedby={undefined}
                    className='surface-panel select-text! shadow-xl data-[vaul-drawer-direction=right]:sm:max-w-lg'
                >
                    <Drawer.Title className='sr-only'>Selection details</Drawer.Title>
                    <Drawer.Close asChild>
                        <Button
                            variant='minimal' icon='cross' className='absolute top-3 right-3 z-10'
                            aria-label='Close details'
                        />
                    </Drawer.Close>

                    {graph && <Selection graph={graph} />}
                </Drawer.Content>
            </Drawer.Root>
        </>
    )
}
