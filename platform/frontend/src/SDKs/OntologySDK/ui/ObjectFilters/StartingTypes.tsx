import { ErrorNotice } from '@/components/ErrorNotice'
import { ObjectFiltersContext } from './sdk/context'
import { useFilterableObjectTypes } from './sdk/useFilterableObjectTypes'
import { TypeRows, TypeSkeleton } from './TypeChecklist/TypeRows'



// Before the first filter, the cards offer the object types to start from.
export function StartingTypes() {

    const available = useFilterableObjectTypes()

    const { data: rids = [] } = available

    const [, [types]] = ObjectFiltersContext.useWith(
        () => null,
        query => [{
            ...query.objectType.meta.getMany(rids),
            enabled: rids.length > 0,
        }],
    )

    return (
        <section className='surface-panel rounded-sm border p-2 dark:border-transparent'>
            <h4 className='type-column-header px-2 py-1'>Object types</h4>

            <ErrorNotice error={available.error ?? types.error} />

            {(available.isPending || types.isLoading) && <TypeSkeleton />}

            {available.data && !rids.length && (
                <p className='type-secondary p-2'>No readable object types are indexed.</p>
            )}

            {types.data && <TypeRows types={Object.values(types.data)} />}
        </section>
    )
}
