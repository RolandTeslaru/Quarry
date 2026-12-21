import { useState } from 'react'
import type { Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ConstellationSDK } from '../../sdk'

interface Props {
    rid:    Constellation.Rid
    onOpen: (search: Ontology.Wayfinder.Search) => void
}



export function SavedSearches({ rid, onOpen }: Props) {

    const [sourceRid, setSourceRid] = useState<Constellation.Rid | null>(null)

    const [saved, [list, other]] = ConstellationSDK.useWith(
        state => state.documents[rid].searches,
        query => [
            query.constellations,
            ...(sourceRid ? [query.constellation(sourceRid)] : []),
        ],
    )

    const source   = other?.data?.constellation
    const searches = sourceRid ? source?.searches : saved

    function remove(index: number) {
        const next = saved.filter((_, position) => position !== index)

        ConstellationSDK.actions.graph.setSearches(rid, next)
    }

    return (
        <section className='mt-2 border-t px-2 pt-3'>
            <div className='flex items-center justify-between gap-2'>
                <h3 className='type-column-header'>Saved searches</h3>
                <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                        <Button variant='minimal' size='xs' endIcon='caret-down' loading={other?.isPending}>
                            <span className='max-w-36 truncate'>{source?.name ?? 'This graph'}</span>
                        </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content>
                        <DropdownMenu.Item onSelect={() => setSourceRid(null)}>This graph</DropdownMenu.Item>
                        {list.data?.constellations.filter(item => item.rid !== rid).map(item => (
                            <DropdownMenu.Item key={item.rid} onSelect={() => setSourceRid(item.rid)}>
                                {item.name}
                            </DropdownMenu.Item>
                        ))}
                    </DropdownMenu.Content>
                </DropdownMenu.Root>
            </div>
            <ErrorNotice error={list.error ?? other?.error} />
            {searches?.length === 0 && <p className='type-secondary py-2'>No searches saved in this graph.</p>}
            {searches?.map((search, index) => (
                <div key={search.name} className='flex items-center gap-1'>
                    <Button
                        icon='path-search'
                        variant='minimal'
                        className='min-w-0 flex-1 justify-start'
                        onClick={() => onOpen(search)}
                    >
                        <span className='truncate'>{search.name}</span>
                    </Button>
                    {!sourceRid && (
                        <Button
                            icon='cross'
                            variant='minimal'
                            aria-label={`Remove ${search.name}`}
                            onClick={() => remove(index)}
                        />
                    )}
                </div>
            ))}
        </section>
    )
}
