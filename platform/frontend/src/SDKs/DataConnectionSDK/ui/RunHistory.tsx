import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import type { DataConnection } from '@quarry/shared/domain'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { BuildStatus } from '@/SDKs/ForgeSDK/ui/BuildStatus'
import { ErrorNotice } from '@/components/ErrorNotice'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'

interface Props {
    sync: DataConnection.Sync
}

/** A sync's runs: the builds of its dataset, newest first. A row opens the build's page: its jobs, why one failed. */
export function RunHistory({ sync }: Props) {
    const navigate = useNavigate()

    const buildsRequest = useInfiniteQuery(ForgeSDK.query.datasetBuilds(sync.outputDatasetRid))

    const [page, setPage] = useState(0)

    const pages  = buildsRequest.data?.pages ?? []
    const builds = pages[page]?.builds ?? []

    async function openPage(next: number) {
        if (next === pages.length) {
            const { isError } = await buildsRequest.fetchNextPage()

            if (isError)
                return
        }

        setPage(next)
    }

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

            <ErrorNotice error={buildsRequest.error} />

            {buildsRequest.isPending && <Spinner className='size-6' role='status' aria-label='Loading' />}

            {buildsRequest.isSuccess && builds.length === 0 && (
                <p className='text-slate-500 py-6'>No runs yet. Start this sync with Run now.</p>
            )}

            {builds.length > 0 && (
                <ListView.Root>
                    <ListView.Header>
                        <ListView.Column className='w-32'>Status</ListView.Column>
                        <ListView.Column>Started</ListView.Column>
                        <ListView.Column>Finished</ListView.Column>
                    </ListView.Header>
                    <ListView.Body>
                        {builds.map(build => (
                            <ListView.Row key={build.rid} onClick={() => void navigate({ to: '/forge/builds/$rid', params: { rid: build.rid } })}>
                                <ListView.Cell>
                                    <BuildStatus status={build.status} />
                                </ListView.Cell>
                                <ListView.Cell secondary><DateTime value={build.createdAt} /></ListView.Cell>
                                <ListView.Cell secondary><DateTime value={build.finishedAt} /></ListView.Cell>
                            </ListView.Row>
                        ))}
                    </ListView.Body>
                </ListView.Root>
            )}

            {buildsRequest.isSuccess && (
                <Pagination
                    offset={page}
                    limit={1}
                    nextOffset={buildsRequest.isFetchingNextPage ? undefined : pages[page].nextBefore && page + 1}
                    onPage={openPage}
                />
            )}
        </section>
    )
}
