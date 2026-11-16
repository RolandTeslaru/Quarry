import type { Ontology } from '@quarry/shared/domain'
import { Detail } from '@/components/Details'
import { number } from '@/utils/format'
import { DatasetCard } from './DatasetCard'

interface Props {
    objectType: Ontology.ObjectType
}

/** Where its objects come from: the backing dataset, one row per object. */
export function ObjectTypeDatasources({ objectType }: Props) {
    const propertyCount = Object.keys(objectType.properties).length

    return (
        <>
            <header className='flex flex-col pt-2'>
                <h1 className='type-page-title'>Datasources</h1>
                <span className='type-secondary'>Each row of the backing dataset is one object.</span>
            </header>

            <DatasetCard title='Backing datasource' datasetRid={objectType.backingDatasetRid}>
                <Detail label='Columns used'>
                    {number(propertyCount)} {propertyCount === 1 ? 'column backs a property' : 'columns back properties'}
                </Detail>
            </DatasetCard>
        </>
    )
}
