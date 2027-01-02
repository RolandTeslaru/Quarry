import { useState } from 'react'
import { createFileRoute, Link, notFound, redirect } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Button } from '@quarry/standard-ui/foundations/button'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { Library } from '@quarry/shared/domain'
import { APP_FOR_TYPE } from '@/routes/shell.layout/components/apps'
import { App } from '@/AppKit'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LibraryExplorer, useLibraryExplorer } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { orNotFound } from '@/utils/loader'
import { LibraryLeftNav } from '../../components/LibraryLeftNav'
import { libraryApp } from '../../definition'

export const Route = createFileRoute('/_shell/library/_explorer/$rid')({
    params: {
        parse: params => {
            const parsed = Library.Resource.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // The Library Explorer opens projects and folders; any other resource opens in its own app.
    beforeLoad: ({ params }) => {
        const type = Library.Resource.getType(params.rid)

        if (Library.Resource.CONTAINERS.includes(type))
            return

        const open = APP_FOR_TYPE[type]?.opens[type]

        if (!open)
            throw notFound()

        throw redirect(open(params.rid))
    },
    // Entering opens the project or folder (others were redirected above): it and the audit
    // `open` in one request. A hover (preload) and a search change (stay) don't.
    loader: async ({ params, cause }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        if (cause === 'enter')
            await orNotFound(LibrarySDK.actions.resource.open(params.rid, libraryApp.id))
    },
    // A preload is only a read: a click after a hover must still run the loader, to open.
    preloadStaleTime: 0,
    component: ResourceRoute,
})

/** A project or folder: the tree at the left, its items in the content, their details at the right. */
function ResourceRoute() {
    const { rid } = Route.useParams()
    const [detailsOpen, setDetailsOpen] = useState(false)
    const { showAs } = useLibraryExplorer()

    return (
        <>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={libraryApp.glyph} />
                    <App.Nav.Rows>
                        {/* The open folder's path, its name the page's title, as every app's resource page has it. */}
                        <ResourceBreadcrumbs rid={rid} root={<LibraryRootLink />} maxLength={80} />
                    </App.Nav.Rows>
                </App.Nav.Start>

                <App.Nav.End>
                    <LibraryExplorer.View.SearchInput className='w-64' />
                    <LibraryExplorer.View.ViewOptions />
                    <LibraryExplorer.View.CreateBtn />
                    <Button
                        variant='minimal'
                        icon='panel-stats'
                        aria-label={detailsOpen ? 'Hide details panel' : 'Show details panel'}
                        aria-pressed={detailsOpen}
                        onClick={() => setDetailsOpen(open => !open)}
                    />
                </App.Nav.End>
            </App.Nav>

            <App.LeftSidebar className='flex-row overflow-hidden'>
                <LibraryLeftNav active='files' />

                <div className='flex w-64 min-w-0 flex-col overflow-y-auto'>
                    <LibraryExplorer.Tree.Header>
                        <LibraryExplorer.Tree.SearchInput />
                    </LibraryExplorer.Tree.Header>
                    <LibraryExplorer.Tree className='px-2' />
                </div>
            </App.LeftSidebar>

            <App.Content>
                {/* The cards keep clear of the edges; the list's stripes run almost to them, as in Finder. */}
                <LibraryExplorer.View className={showAs === 'list' ? 'p-2' : 'px-6 pt-4 pb-6'} />
            </App.Content>

            {/* Nothing to show yet: the selection's details will go here. */}
            {detailsOpen && (
                <App.RightSidebar>
                    <NonIdealState icon='panel-stats' description='Nothing to show yet.' />
                </App.RightSidebar>
            )}
        </>
    )
}

/** The breadcrumbs' first crumb: back to the projects. */
function LibraryRootLink() {
    return (
        <Breadcrumb.Link asChild>
            <Link to='/library'>Library</Link>
        </Breadcrumb.Link>
    )
}
