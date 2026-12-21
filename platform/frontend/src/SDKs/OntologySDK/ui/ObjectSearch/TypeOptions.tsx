import { useState } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { ListView } from '@/components/ListView'
import { ObjectTypeIcon } from '../OntologyIcons'
import type { FilterProps } from './Filters'

interface Props extends Pick<FilterProps, 'request' | 'types' | 'loading' | 'onChange'> {
    searchable?: boolean
}



export function TypeOptions({ request, types, onChange, loading, searchable }: Props) {

    const [search, setSearch] = useState('')
    const query = search.trim().toLowerCase()

    const matches = Object.values(types ?? {}).filter(type =>
        type.name.toLowerCase().includes(query) || type.apiName.toLowerCase().includes(query),
    )

    const first    = request.filters[0]
    const selected = new Set(first?.type === 'objectType' ? first.rids : [])

    function toggle(rid: Ontology.ObjectType.Rid) {
        if (selected.has(rid))
            selected.delete(rid)
        else
            selected.add(rid)

        if (selected.size === 0)
            return onChange([])

        onChange([{
            type: 'objectType',
            rids: [...selected],
        }])
    }

    const options = matches.map(type => (
        <label key={type.rid} className='flex h-8 cursor-pointer items-center gap-2 rounded px-2 hover:bg-accent'>
            <Checkbox
                checked={selected.has(type.rid)}
                onCheckedChange={() => toggle(type.rid)}
            />
            <ObjectTypeIcon ui={type.ui} />
            <span className='min-w-0 flex-1 truncate text-sm'>{type.name}</span>
        </label>
    ))

    const rows = loading ? (
        <ListView.Skeleton
            checkbox
            striped={false}
            count={10}
            iconClassName='size-5'
            aria-label='Loading object types'
        />
    ) : options

    if (!searchable)
        return rows

    return (
        <>
            <SearchInput
                shape='input'
                size='sm'
                wrapperClassName='mx-2 mt-2 mb-1 shrink-0'
                aria-label='Filter object types'
                placeholder='Filter object types…'
                onSearch={setSearch}
            />

            <ScrollArea.Root className='min-h-0 flex-1'>
                <div className='px-0.5 pb-1'>
                    {!loading && !matches.length && (
                        <p className='p-2 type-secondary'>No matching object types.</p>
                    )}
                    {rows}
                </div>
            </ScrollArea.Root>
        </>
    )
}
