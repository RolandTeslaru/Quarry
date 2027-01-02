import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { App } from '@/AppKitNext'
import { LibraryExplorer, type Cwd } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { resourceDialog, resourceRoute } from '@/routes/shell.layout/components/apps'
import { getFolderRoute } from '../definition'
import { ExplorerNav } from './ExplorerNav'
import { ExplorerViews, type View } from './ExplorerViews'
import { Files } from './Files'

interface Props {
    cwd:   Cwd
    view?: View
}



export function Explorer({ cwd, view = 'files' }: Props) {

    const navigate = useNavigate()

    function openFolder(rid: Cwd) {
        if (rid)
            void navigate(getFolderRoute(rid))
        else
            void navigate({ to: '/library-next' })
    }

    function openItem(resource: Library.Resource.Base) {
        const openDialog = resourceDialog(resource.type)

        if (openDialog)
            void openDialog(resource.rid)
        else
            void navigate(resourceRoute(resource.type, resource.rid))
    }

    return (
        <LibraryExplorer.Root storageKey='library-next' cwd={cwd} setCwd={openFolder} onItemClick={openItem}>
            <ExplorerLayout view={view} />
        </LibraryExplorer.Root>
    )
}



function ExplorerLayout({ view }: { view: View }) {

    const [treeOpen, setTreeOpen]       = useState(true)
    const [detailsOpen, setDetailsOpen] = useState(false)

    const navigation = {
        view,
        treeOpen,
        detailsOpen,
        toggleTree:    () => setTreeOpen(open => !open),
        toggleDetails: () => setDetailsOpen(open => !open),
    }

    return (
        <App.Overlay>
            <App.LeftSidebar className='flex-row overflow-hidden'>
                <ExplorerViews view={view} />

                {treeOpen && (
                    <div className='flex w-60 min-w-0 flex-col overflow-y-auto'>
                        <LibraryExplorer.Tree.Header>
                            <LibraryExplorer.Tree.SearchInput />
                        </LibraryExplorer.Tree.Header>
                        <LibraryExplorer.Tree className='px-2' />
                    </div>
                )}
            </App.LeftSidebar>

            {view !== 'trash' && <ExplorerNav {...navigation} />}

            {view === 'files' && <Files detailsOpen={detailsOpen} />}

            {view === 'recents' && (
                <App.Content>
                    <Home.Recents search onCard={false} showMenu={false} className='p-4' />
                </App.Content>
            )}

            {view === 'trash' && (
                <LibraryExplorer.Trash>
                    {(actions, items) => (
                        <>
                            <ExplorerNav {...navigation} actions={actions} />
                            <App.Content className='p-2'>{items}</App.Content>
                        </>
                    )}
                </LibraryExplorer.Trash>
            )}

            {view !== 'files' && (
                <App.StatusBar>
                    <LibraryExplorer.View.Breadcrumbs />
                </App.StatusBar>
            )}
        </App.Overlay>
    )
}
