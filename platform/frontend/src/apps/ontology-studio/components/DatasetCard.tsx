import { Link } from '@tanstack/react-router'
import { Fragment, type ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import type { Dataset } from '@quarry/shared/domain'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago, dateTime, number } from '@/utils/format'
import { TypeCard, TypeCardSkeleton } from './TypeCard'

interface Props {
    title:      string
    datasetRid: Dataset.Rid
    /** What the type reads from it, after its latest version. */
    children:   ReactNode
}

/** A dataset a type reads: its name and place, its latest version, what the type reads from it, and its RID. */
export function DatasetCard({ title, datasetRid, children }: Props) {
    const [dataset, [datasetRequest, latestRequest]] = DatasetsSDK.useWith(
        state => state.datasets[datasetRid],
        query => [query.dataset.get(datasetRid), query.dataset.getLatestTransaction(datasetRid)],
    )

    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, datasetRid),
        query => [query.resource.getPath(datasetRid)],
    )

    if (datasetRequest.isPending || latestRequest.isPending || pathRequest.isPending)
        return (
            <TypeCard title={title}>
                <TypeCardSkeleton />
            </TypeCard>
        )

    if (datasetRequest.error || latestRequest.error || pathRequest.error)
        return (
            <TypeCard title={title}>
                <div className='p-4'><ErrorNotice error={datasetRequest.error ?? latestRequest.error ?? pathRequest.error} /></div>
            </TypeCard>
        )

    const finishedAt = latestRequest.data.transaction?.finishedAt ?? null

    return (
        <TypeCard title={title}>
            <div className='flex items-center gap-2.5 border-b px-4 py-3'>
                <ResourceIcon type='dataset' size='sm' />
                <div className='flex min-w-0 flex-1 flex-col'>
                    <span className='truncate type-label font-medium'>{dataset.name}</span>
                    <span className='flex min-w-0 flex-wrap items-center gap-x-1 type-secondary'>
                        {path.slice(0, -1).map(ancestor => (
                            <Fragment key={ancestor.rid}>
                                <span>/</span>
                                <span className='truncate'>{ancestor.name}</span>
                            </Fragment>
                        ))}
                    </span>
                </div>
                <Button asChild icon='share'>
                    <Link {...resourceRoute('dataset', dataset.rid)}>Open</Link>
                </Button>
            </div>

            <Details className='grid-cols-[9rem_1fr] p-4'>
                <Detail label='Latest version'>{number(dataset.lastSequence)}</Detail>
                <Detail label='Updated'>
                    {finishedAt
                        ? <span title={dateTime(finishedAt)}>{ago(finishedAt)}</span>
                        : <span className='text-muted-foreground'>No data yet</span>}
                </Detail>
                {children}
                <Detail label='RID'>
                    <Copyable value={dataset.rid} what='Dataset RID' />
                </Detail>
            </Details>
        </TypeCard>
    )
}
