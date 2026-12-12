import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Library } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Icon } from '@quarry/standard-ui/icons'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { App } from '@/AppKitNext'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LibraryExplorer, useLibraryExplorer } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import type { View } from './ExplorerViews'

interface Props {
    view:          View
    actions?:      ReactNode
    treeOpen:      boolean
    detailsOpen:   boolean
    toggleTree:    () => void
    toggleDetails: () => void
}



export function ExplorerNav({ view, actions, treeOpen, detailsOpen, toggleTree, toggleDetails }: Props) {

    const app             = App.useApp()
    const navigate        = useNavigate()
    const { cwd, setCwd } = useLibraryExplorer()
    const folder          = LibrarySDK.useStore(state => cwd && state.resources[cwd])
    const path            = LibrarySDK.useStore(state => cwd ? LibrarySDK.selectors.path(state, cwd) : [])
    const showDetails     = view === 'files' && cwd !== null

    function openOriginal() {
        if (cwd) {
            void navigate({
                to:     '/library/$rid',
                params: { rid: cwd },
            })
        } else {
            void navigate({ to: '/library' })
        }
    }

    async function copyPath() {
        try {
            await navigator.clipboard.writeText(Library.Resource.getPath(path))

            NotificationSDK.toast.success('Path copied')
        } catch {
            NotificationSDK.toast.error("Couldn't copy the path")
        }
    }

    const titles: Record<View, string> = {
        files:   folder?.name ?? app.label,
        recents: 'Recents',
        trash:   'Trash',
    }

    const menus = (
        <App.Nav.Menubar>
            <Menubar.Menu>
                <Menubar.Trigger>File</Menubar.Trigger>
                <Menubar.Content>
                    <Menubar.Item onSelect={() => setCwd(null)}>
                        <Icon name='projects' />
                        All projects
                    </Menubar.Item>
                    {folder && (
                        <Menubar.Item onSelect={() => setCwd(folder.parentRid)}>
                            <Icon name='arrow-up' />
                            Go up one level
                        </Menubar.Item>
                    )}
                    <Menubar.Separator />
                    <Menubar.Item onSelect={openOriginal}>
                        <Icon name='folder-open' />
                        Open in original Explorer
                    </Menubar.Item>
                </Menubar.Content>
            </Menubar.Menu>

            <Menubar.Menu>
                <Menubar.Trigger>Edit</Menubar.Trigger>
                <Menubar.Content>
                    <Menubar.Item disabled={path.length === 0} onSelect={copyPath}>
                        <Icon name='duplicate' />
                        Copy path
                    </Menubar.Item>
                    {folder && (
                        <Menubar.Item onSelect={() => LibrarySDK.dialogs.resource.openRename(folder)}>
                            <Icon name='edit' />
                            Rename…
                        </Menubar.Item>
                    )}
                </Menubar.Content>
            </Menubar.Menu>

            <Menubar.Menu>
                <Menubar.Trigger>View</Menubar.Trigger>
                <Menubar.Content>
                    <Menubar.CheckboxItem checked={treeOpen} onCheckedChange={toggleTree}>
                        Project tree
                    </Menubar.CheckboxItem>
                    {showDetails && (
                        <Menubar.CheckboxItem checked={detailsOpen} onCheckedChange={toggleDetails}>
                            Details panel
                        </Menubar.CheckboxItem>
                    )}
                </Menubar.Content>
            </Menubar.Menu>
        </App.Nav.Menubar>
    )

    return (
        <App.Nav className='@container'>
            <App.Nav.Start>
                <App.Nav.Icon glyph={app.glyph} bare />
                <App.Nav.Rows>
                    <App.Nav.Title>{titles[view]}</App.Nav.Title>
                    {menus}
                </App.Nav.Rows>
            </App.Nav.Start>

            <App.Nav.End>
                {view === 'files' && (
                    <>
                        <LibraryExplorer.View.SearchInput className='w-64 max-w-[25cqw] @max-xl:hidden' />
                        <LibraryExplorer.View.ViewOptions />
                        <LibraryExplorer.View.CreateBtn />
                    </>
                )}

                {actions}

                {showDetails && (
                    <Button
                        variant='minimal'
                        icon='panel-stats'
                        aria-label='Details panel'
                        aria-pressed={detailsOpen}
                        onClick={toggleDetails}
                    />
                )}
            </App.Nav.End>
        </App.Nav>
    )
}
