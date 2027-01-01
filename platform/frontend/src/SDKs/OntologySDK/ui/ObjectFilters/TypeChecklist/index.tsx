import { useState } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Pagination } from '@/components/Pagination'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { useFilterableObjectTypes } from '../sdk/useFilterableObjectTypes'
import { TypeRows, TypeSkeleton } from './TypeRows'

type Rid = Ontology.ObjectType.Rid

const PAGE_SIZE    = 25
const SEARCH_DELAY = 200



// The object types to start from, to tick and search. Beside a list of objects, in place of the cards.
export function TypeChecklist() {

    const available = useFilterableObjectTypes()

    return <Checklist rids={available.data} error={available.error} />
}



interface ChecklistProps {
    rids:   Rid[] | undefined       // once they're known
    error?: Error | null
}



export function Checklist({ rids, error }: ChecklistProps) {

    const [search, setSearch] = useState('')

    const types = Pagination.useScroll(
        offset => OntologySDK.query.objectType.list({
            rids,
            searchText: search,
            limit:      PAGE_SIZE,
            offset,
        }),
        { enabled: rids !== undefined },
    )

    return (
        <>
            <SearchInput
                size='sm'
                variant='ghost-no-focus'
                wrapperClassName='box-content flex h-11 shrink-0 items-center border-b px-1'
                aria-label='Filter object types'
                placeholder='Filter object types…'
                delay={SEARCH_DELAY}
                onSearch={setSearch}
            />

            <ScrollArea.Root key={search} className='min-h-0 flex-1'>
                <div className='px-0.5 py-1'>
                    <ErrorNotice error={error} />

                    {!rids && !error && <TypeSkeleton />}

                    <Pagination.QueryResult request={types} skeleton={<TypeSkeleton />}>
                        {({ items }) => {
                            if (!items.length)
                                return <p className='p-2 type-secondary'>No matching object types.</p>

                            return <TypeRows types={items} />
                        }}
                    </Pagination.QueryResult>
                </div>
            </ScrollArea.Root>
        </>
    )
}
