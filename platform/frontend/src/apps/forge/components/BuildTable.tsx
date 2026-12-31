import { useNavigate } from '@tanstack/react-router'
import { Forge, type Library } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { BuildStatus } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { Empty } from '@/components/Empty'
import { ResourceLink } from '@/components/ResourceLink'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { BuildResourceFilter } from './BuildResourceFilter'
import { BuildStatusFilter } from './BuildStatusFilter'

const COLUMNS: DataListView.Column<Forge.API.Build.List.Request>[] = [
    { label: 'Status', className: 'w-32' },
    { label: 'Builds' },
    { label: 'Branch', className: 'w-24' },
    { label: 'Started', sort: 'createdAt', direction: 'desc', className: 'w-44' },
]

/** The builds the user can see, newest first: each row opens the build's page, its jobs live (and when it finished). */
export function BuildTable() {
    const navigate = useNavigate()
    const list     = DataListView.useList(Forge.API.Build.List.Request)

    const [, [request]] = ForgeSDK.useWith(
        () => null,
        query => [query.build.list(list.params)],
    )

    const { resourceRids, statuses } = list.params

    const filtered = resourceRids.length > 0 || statuses.length > 0

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Toolbar>
                <BuildResourceFilter value={resourceRids} onChange={rids => list.set({ resourceRids: rids })} />
                <BuildStatusFilter value={statuses} onChange={next => list.set({ statuses: next })} />
            </DataListView.Toolbar>

            <DataListView.Table
                onCard
                aria-label='Builds'
                items={request.data?.builds}
                columns={COLUMNS}
                empty={filtered ? 'No builds match these filters.' : (
                    <Empty
                        icon='build'
                        title='No builds yet'
                        description='Build a dataset and it shows here: what it built, and how it went.'
                    />
                )}
            >
                {build => (
                    <ListView.Row key={build.rid} onClick={() => void navigate({ to: '/forge/builds/$rid', params: { rid: build.rid } })}>
                        <ListView.Cell>
                            <BuildStatus status={build.status} />
                        </ListView.Cell>
                        <ListView.Cell>
                            <div className='flex gap-x-3'>
                                {build.target.resourceRids.map(rid => <TargetResource key={rid} rid={rid} />)}
                            </div>
                        </ListView.Cell>
                        <ListView.Cell secondary>{build.branch}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={build.createdAt} /></ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

interface TargetResourceProps {
    rid: Library.Resource.Rid
}

/**
 * A target by name, linking to it — its library path is fetched once and cached. In a clickable row, following it
 * doesn't also open the row.
 */
export function TargetResource({ rid }: TargetResourceProps) {
    const [resource] = LibrarySDK.useWith(
        state => state.resources[rid],
        query => [query.resource.getPath(rid)],
    )

    if (!resource)
        return <span className='text-slate-500'>…</span>

    return (
        <span onClick={event => event.stopPropagation()}>
            <ResourceLink resource={resource} />
        </span>
    )
}
