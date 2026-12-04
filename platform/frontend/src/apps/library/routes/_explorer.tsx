import { useState } from 'react'
import { createFileRoute, Outlet, useNavigate, useParams } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibraryExplorer, type Cwd } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { resourceDialog, resourceRoute } from '@/routes/shell.layout/components/apps'

/**
 * The explorer's frame around a folder, the trash and the cloud: each page renders its own nav, sidebars and
 * content, which place themselves by grid area. Kept mounted between them, it remembers the folder last open.
 */
export const Route = createFileRoute('/_shell/library/_explorer')({
    component: ExplorerLayout,
})

function ExplorerLayout() {
    const navigate = useNavigate()
    // The open folder's; none on the trash and the cloud.
    const rid = useParams({ from: '/_shell/library/_explorer/$rid', shouldThrow: false })?.rid

    // Kept while the trash is open, for Files to go back to.
    const [lastFolder, setLastFolder] = useState<Cwd>(rid ?? null)

    if (rid && rid !== lastFolder)
        setLastFolder(rid)

    function openFolder(next: Cwd) {
        if (next)
            void navigate({ to: '/library/$rid', params: { rid: next } })
        else
            void navigate({ to: '/library' })
    }

    // In its app's dialog, over the Library, if it opens in one; else at its app's route.
    function openItem(resource: Library.Resource.Base) {
        const openDialog = resourceDialog(resource.type)

        if (openDialog)
            void openDialog(resource.rid)
        else
            void navigate(resourceRoute(resource.type, resource.rid))
    }

    return (
        <LibraryExplorer.Root storageKey='explorer' cwd={rid ?? lastFolder} setCwd={openFolder} onItemClick={openItem}>
            <App.Overlay>
                <Outlet />
            </App.Overlay>
        </LibraryExplorer.Root>
    )
}
