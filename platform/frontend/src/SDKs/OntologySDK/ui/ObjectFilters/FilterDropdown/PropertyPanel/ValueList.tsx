import { useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'
import { matchesSearch } from '@/hooks/useSearch'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { getValueName } from '../../names'
import { ObjectFiltersContext } from '../../sdk/context'
import type { FilterInput } from './index'

type Value = NonNullable<Ontology.Property.Value>

// A shorter list is read faster than it's searched.
const SEARCHABLE_FROM = 9

const PAGE_SIZE = 25

interface Props {
    position: number
    property: Ontology.Property.ApiName
}



export function ValueList({ position, property }: Props) {

    const [text, lockedFilters, filters] = ObjectFiltersContext.useStore(s => [s.text, s.lockedFilters, s.filters])

    const form   = useFormContext<FilterInput>()
    const values = form.watch('values')

    const [search, setSearch] = useState('')

    const request = Pagination.useScroll(offset => OntologySDK.query.object.getFilterValues({
        text,
        filters: [...lockedFilters, ...filters.slice(0, position)],       // the values left by the ones before it
        property,
        search,
        page: {
            limit: PAGE_SIZE,
            offset,
        },
    }))

    const { items } = request.data ?? { items: [] }

    const selected  = new Set(values)
    const available = getAvailable(items, selected, search)

    function handleToggle(value: Value) {
        const next = new Set(selected)

        if (next.has(value))
            next.delete(value)
        else
            next.add(value)

        form.setValue('values', [...next])
    }

    return (
        <>
            {(available.length >= SEARCHABLE_FROM || search) && (
                <SearchInput
                    size='xs'
                    shape='input'
                    wrapperClassName='shrink-0 [&_svg]:size-3.5'
                    placeholder='Filter values…'
                    aria-label='Filter values'
                    defaultValue={search}
                    onSearch={setSearch}
                />
            )}

            <div
                key={search}
                className='-mx-3 -my-2 max-h-60 scroll-py-2 overflow-y-auto overscroll-contain
                    mask-y-from-[calc(100%-0.5rem)] px-3 py-2'
            >
                <Pagination.QueryResult
                    request={request}
                    skeleton={<ListView.Skeleton onCard checkbox count={6} aria-label='Loading filter values' />}
                >
                    {() => (
                        <>
                            {!available.length && search && (
                                <p className='type-secondary'>No matching values.</p>
                            )}

                            {!available.length && !search && (
                                <p className='type-secondary'>No values in these results.</p>
                            )}

                            <ListView.Root onCard aria-label='Filter values'>
                                <ListView.Body>
                                    {available.map(value => (
                                        <ValueRow
                                            key={String(value)}
                                            label={getValueName(value)}
                                            checked={selected.has(value)}
                                            onToggle={() => handleToggle(value)}
                                        />
                                    ))}
                                </ListView.Body>
                            </ListView.Root>
                        </>
                    )}
                </Pagination.QueryResult>
            </div>
        </>
    )
}



interface ValueRowProps {
    label:    string
    checked:  boolean
    onToggle: () => void
}



function ValueRow({ label, checked, onToggle }: ValueRowProps) {
    return (
        <ListView.Row>
            <ListView.Cell className='p-0'>
                <label className='flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-accent'>
                    <Checkbox checked={checked} onCheckedChange={onToggle} />
                    <span className='min-w-0 flex-1 truncate text-sm' title={label}>{label}</span>
                </label>
            </ListView.Cell>
        </ListView.Row>
    )
}



// The values loaded so far, and the checked ones even if a preceding filter now hides them.
function getAvailable(items: Value[], selected: ReadonlySet<Value>, search: string): Value[] {

    const available = new Set(items)

    for (const value of selected)
        if (matchesSearch(getValueName(value), search))
            available.add(value)

    return [...available]
}
