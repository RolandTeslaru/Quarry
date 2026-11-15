import { Link, useNavigate } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import type { Library } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibraryExplorer, type Cwd } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { Empty } from '@/components/Empty'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { libraryApp } from '../definition'
import { ProjectCards } from './ProjectCards'

/** The app's sections, chosen in the left nav. Files is the default; the others live in `?tab=`. */
export type LibraryTab = 'files' | 'cloud' | 'trash'

interface Props {
    /** The open folder from the URL: a project or folder, or null for the projects. */
    cwd: Cwd
    tab: LibraryTab
}

/**
 * The Library Explorer: Files (the tree in the left sidebar; the projects as
 * cards, or the open folder's items, in the content), Cloud (not built yet)
 * and Trash.
 */
export function LibraryExplorerApp({ cwd, tab }: Props) {
    const navigate = useNavigate()

    function openFolder(next: Cwd) {
        if (next === null) {
            void navigate({ to: '/library' })

            return
        }

        void navigate({ to: '/library/$rid', params: { rid: next } })
    }

    function openItem(resource: Library.Resource.Base) {
        void navigate(resourceRoute(resource.type, resource.rid))
    }

    function openTab(next: LibraryTab) {
        if (next === 'files') {
            void navigate({ to: '/library' })

            return
        }

        void navigate({ to: '/library', search: { tab: next } })
    }

    return (
        <LibraryExplorer.Root cwd={cwd} setCwd={openFolder} onItemClick={openItem}>
            <App.Overlay>
                <App.Nav>
                    <App.Nav.Start>
                        <App.Nav.Icon glyph={libraryApp.glyph} />
                        <App.Nav.Rows>
                            {/* The open folder's path, its name the page's title, as every app's resource page has it. */}
                            {tab === 'files' && (cwd
                                ? <ResourceBreadcrumbs rid={cwd} root={<LibraryRootLink />} />
                                : <App.Nav.Title>Library</App.Nav.Title>)}
                            {tab === 'cloud' && <App.Nav.Title>Cloud</App.Nav.Title>}
                            {tab === 'trash' && <App.Nav.Title>Trash</App.Nav.Title>}
                        </App.Nav.Rows>
                    </App.Nav.Start>

                    {tab === 'files' && (
                        <App.Nav.End>
                            <LibraryExplorer.View.SearchInput className='w-64' />
                            <LibraryExplorer.View.CreateBtn />
                        </App.Nav.End>
                    )}
                </App.Nav>

                <App.LeftSidebar className='flex-row overflow-hidden'>
                    <App.LeftNav>
                        <App.LeftNav.Item
                            icon='folder-close'
                            label='Files'
                            active={tab === 'files'}
                            onSelect={() => openTab('files')}
                        />
                        <App.LeftNav.Item
                            icon='cloud'
                            label='Cloud — coming soon'
                            active={tab === 'cloud'}
                            disabled
                            onSelect={() => openTab('cloud')}
                        />
                        <App.LeftNav.Item
                            icon='trash'
                            label='Trash'
                            active={tab === 'trash'}
                            onSelect={() => openTab('trash')}
                        />
                    </App.LeftNav>

                    {tab === 'files' && (
                        <div className='flex w-64 min-w-0 flex-col overflow-y-auto'>
                            <LibraryExplorer.Tree.Header>
                                <LibraryExplorer.Tree.SearchInput />
                            </LibraryExplorer.Tree.Header>
                            <LibraryExplorer.Tree className='px-2' />
                        </div>
                    )}
                </App.LeftSidebar>

                <App.Content>
                    {tab === 'files' && <FilesTab cwd={cwd} />}
                    {tab === 'cloud' && <PlaceholderTab icon='cloud' title='Cloud is coming' />}
                    {tab === 'trash' && <PlaceholderTab icon='trash' title='Trash' />}
                </App.Content>
            </App.Overlay>
        </LibraryExplorer.Root>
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

interface FilesTabProps {
    cwd: Cwd
}

/** The projects as cards; inside a project, the open folder's items. */
function FilesTab({ cwd }: FilesTabProps) {
    if (cwd === null)
        return <ProjectCards className='px-6 pb-6' />

    return <LibraryExplorer.View className='px-6 pb-6' />
}

interface PlaceholderTabProps {
    icon:  'cloud' | 'trash'
    title: string
}

/** A section that isn't built yet. Trash needs an endpoint listing trashed resources (and one restoring them). */
function PlaceholderTab({ icon, title }: PlaceholderTabProps) {
    const description = icon === 'trash'
        ? 'Trashed projects, folders and datasets will be listed here, ready to restore.'
        : 'Files from cloud storage will show up here.'

    return (
        <div className='px-6 pb-6'>
            <Empty icon={icon} title={title} description={description} />
        </div>
    )
}
