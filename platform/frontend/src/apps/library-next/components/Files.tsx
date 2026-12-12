import type { Library } from '@quarry/shared/domain'
import { App } from '@/AppKitNext'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LibraryExplorer, matchesQuery, useLibraryExplorer } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { DateTime } from '@/components/DateTime'
import { Detail, Details } from '@/components/Details'
import { ResourceIcon } from '@/components/ResourceIcon'
import { RESOURCE_TYPE_LABELS } from '@/routes/shell.layout/components/apps'



export function Files({ detailsOpen }: { detailsOpen: boolean }) {

    const { cwd, showAs, searchQuery } = useLibraryExplorer()

    const resources = LibrarySDK.useStore(state => {
        if (cwd)
            return LibrarySDK.selectors.children(state, cwd)

        return LibrarySDK.selectors.projects(state)
    })

    const count = resources.filter(resource => matchesQuery(resource, searchQuery)).length

    return (
        <>
            <App.Content className='@container'>
                <LibraryExplorer.View
                    className={showAs === 'list'
                        ? 'p-2 @max-2xl:[&_tr>:last-child]:hidden @max-md:[&_tr>:nth-child(2)]:hidden'
                        : 'px-6 pt-4 pb-6'}
                />
            </App.Content>

            {detailsOpen && cwd && <FolderDetails rid={cwd} />}

            <App.StatusBar actions={<span>{count} {count === 1 ? 'item' : 'items'}</span>}>
                <LibraryExplorer.View.Breadcrumbs />
            </App.StatusBar>
        </>
    )
}



function FolderDetails({ rid }: { rid: Library.Resource.Rid }) {

    const folder = LibrarySDK.useStore(state => state.resources[rid])

    return (
        <App.RightSidebar className='w-72'>
            <div className='flex flex-col gap-2 border-b p-4'>
                <ResourceIcon type={folder.type} size='lg' />
                <h2 className='type-section-title wrap-anywhere'>{folder.name}</h2>
                {folder.description && <p className='type-secondary'>{folder.description}</p>}
            </div>

            <Details className='grid-cols-[auto_1fr] p-4'>
                <Detail label='Kind'>{RESOURCE_TYPE_LABELS[folder.type]}</Detail>
                <Detail label='Created'><DateTime value={folder.createdAt} /></Detail>
                <Detail label='Modified'><DateTime value={folder.updatedAt} /></Detail>
            </Details>
        </App.RightSidebar>
    )
}
