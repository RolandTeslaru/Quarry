import { useNavigate } from '@tanstack/react-router'
import { Forge, type Library } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { BUILD_STATUS_ICONS, BUILD_STATUSES, BuildStatusIcon } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { Empty } from '@/components/Empty'
import { ResourceLink } from '@/components/ResourceLink'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'

const STATUS_OPTIONS = Forge.Build.Status.options.map(status => ({
    value: status,
    label: BUILD_STATUSES[status].label,
    icon:  BUILD_STATUS_ICONS[status],
}))

const COLUMNS: DataListView.Column<Forge.API.Build.List.Request>[] = [
    {
        label:  'Builds',
        filter: {
            by:     'resourceRids',
            picker: { label: 'Select resources…', icon: 'folder-open', open: selectResources },
        },
    },
    { label: 'Branch', className: 'w-24' },
    { label: 'Started', sort: 'createdAt', direction: 'desc', className: 'w-44' },
    {
        label:      'Status',
        className:  'w-28 text-center',
        sort:       'status',
        sortLabels: { asc: 'Failed first', desc: 'Succeeded first' },
        filter:     { by: 'statuses', options: STATUS_OPTIONS },
    },
]

/** The builds the user can see, newest first: each row opens the build's page, its jobs live (and when it finished). */
export function BuildTable() {
    const navigate = useNavigate()
    const list     = DataListView.useList(Forge.API.Build.List.Request)

    const [, [request]] = ForgeSDK.useWith(
        () => null,
        query => [query.build.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Builds'
                request={request}
                columns={COLUMNS}
                empty={
                    <Empty
                        icon='build'
                        title='No builds yet'
                        description='Build a dataset and it shows here: what it built, and how it went.'
                    />
                }
            >
                {build => (
                    <ListView.Row key={build.rid} onClick={() => void navigate({ to: '/forge/builds/$rid', params: { rid: build.rid } })}>
                        <ListView.Cell>
                            <div className='flex gap-x-3'>
                                {build.target.resourceRids.map(rid => <TargetResource key={rid} rid={rid} />)}
                            </div>
                        </ListView.Cell>
                        <ListView.Cell secondary>{build.branch}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={build.createdAt} /></ListView.Cell>
                        <ListView.Cell className='text-center'><BuildStatusIcon status={build.status} /></ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

// Opens beside the first one chosen, if it's loaded.
function selectResources(chosen: string[], onSelect: (rids: string[]) => void) {

    const rids  = chosen as Library.Resource.Rid[]
    const first = LibrarySDK.state.resources[rids[0]]

    let initialCwd: Library.Resource.Rid | undefined

    if (first && first.parentRid)
        initialCwd = first.parentRid

    LibrarySDK.dialogs.resource.openSelector({
        accept:           ['dataset', 'object-type'],
        multiple:         true,
        initialSelection: rids,
        initialCwd,
        onSelect,
    })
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
