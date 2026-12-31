import { useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { type DataConnection, Forge } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { BuildStatus } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'

// A build's own events are per build: the history is asked for again while it's on screen.
const REFRESH_MS = 30_000

const COLUMNS: DataListView.Column<Forge.API.Build.List.Request>[] = [
    { label: 'Status', className: 'w-32' },
    { label: 'Started', sort: 'createdAt', direction: 'desc' },
    { label: 'Finished' },
]

interface Props {
    sync: DataConnection.Sync
}

/** A sync's runs: the builds of its dataset, newest first. A row opens the build's page: its jobs, why one failed. */
export function RunHistory({ sync }: Props) {
    const navigate = useNavigate()
    const list     = DataListView.useList(Forge.API.Build.List.Request, { resourceRids: [sync.outputDatasetRid] })

    const [, [buildsRequest]] = ForgeSDK.useWith(
        () => null,
        query => [{ ...query.build.list(list.params), refetchInterval: REFRESH_MS }],
    )

    return (
        <section className='border-t border-border p-4'>
            <div className='section-toolbar'>
                <div>
                    <h2 className='section-title'>Run history</h2>
                    <p className='text-sm text-slate-500'>{sync.name} · refreshes automatically</p>
                </div>
                <Button
                    icon='refresh'
                    variant='minimal'
                    aria-label='Refresh runs'
                    loading={buildsRequest.isFetching}
                    onClick={() => void buildsRequest.refetch()}
                />
            </div>

            <DataListView.Root list={list} request={buildsRequest}>
                <DataListView.Table
                    aria-label='Runs'
                    items={buildsRequest.data?.builds}
                    columns={COLUMNS}
                    empty='No runs yet. Start this sync with Run now.'
                >
                    {build => (
                        <ListView.Row key={build.rid} onClick={() => void navigate({ to: '/forge/builds/$rid', params: { rid: build.rid } })}>
                            <ListView.Cell>
                                <BuildStatus status={build.status} />
                            </ListView.Cell>
                            <ListView.Cell secondary><DateTime value={build.createdAt} /></ListView.Cell>
                            <ListView.Cell secondary><DateTime value={build.finishedAt} /></ListView.Cell>
                        </ListView.Row>
                    )}
                </DataListView.Table>

                <DataListView.Pagination />
            </DataListView.Root>
        </section>
    )
}
