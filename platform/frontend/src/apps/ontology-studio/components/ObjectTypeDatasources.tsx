import { Link } from '@tanstack/react-router'
import { Fragment } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import type { Ontology } from '@quarry/shared/domain'
import { CatalogSDK } from '@/SDKs/CatalogSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago, dateTime, number } from '@/utils/format'
import { ObjectTypeCard, ObjectTypeCardSkeleton } from './ObjectTypeCard'

interface Props {
    objectType: Ontology.ObjectType
}

/** Where its objects come from: the backing dataset, one row per object. */
export function ObjectTypeDatasources({ objectType }: Props) {
    return (
        <>
            <header className='flex flex-col pt-2'>
                <h1 className='type-page-title'>Datasources</h1>
                <span className='type-secondary'>Each row of the backing dataset is one object.</span>
            </header>

            <BackingDatasourceCard objectType={objectType} />
        </>
    )
}

/** The backing dataset: its name and place, its latest version, and how many of its columns back properties. */
function BackingDatasourceCard({ objectType }: Props) {
    const datasetRid = objectType.backingDatasetRid

    const [dataset, [datasetRequest, latestRequest]] = CatalogSDK.useWith(
        state => state.datasets[datasetRid],
        query => [query.dataset(datasetRid), query.latestTransaction(datasetRid)],
    )

    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, datasetRid),
        query => [query.path(datasetRid)],
    )

    if (datasetRequest.isPending || latestRequest.isPending || pathRequest.isPending)
        return (
            <ObjectTypeCard title='Backing datasource'>
                <ObjectTypeCardSkeleton />
            </ObjectTypeCard>
        )

    if (datasetRequest.error || latestRequest.error || pathRequest.error)
        return (
            <ObjectTypeCard title='Backing datasource'>
                <div className='p-4'><ErrorNotice error={datasetRequest.error ?? latestRequest.error ?? pathRequest.error} /></div>
            </ObjectTypeCard>
        )

    const finishedAt = latestRequest.data.transaction?.finishedAt ?? null
    const propertyCount = Object.keys(objectType.properties).length

    return (
        <ObjectTypeCard title='Backing datasource'>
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
                <Detail label='Columns used'>
                    {number(propertyCount)} {propertyCount === 1 ? 'column backs a property' : 'columns back properties'}
                </Detail>
                <Detail label='RID'>
                    <Copyable value={dataset.rid} what='Dataset RID' />
                </Detail>
            </Details>
        </ObjectTypeCard>
    )
}
