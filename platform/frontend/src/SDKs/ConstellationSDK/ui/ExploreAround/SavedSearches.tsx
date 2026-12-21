import { useState } from 'react'
import type { Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { ErrorNotice } from '@/components/ErrorNotice'
import { useTask } from '@/hooks/useTask'
import { ConstellationSDK } from '../../sdk'

interface Props {
    rid:    Constellation.Rid
    onOpen: (search: Ontology.Wayfinder.Search) => void
}



export function SavedSearches({ rid, onOpen }: Props) {

    const [source, setSource] = useState<Constellation | null>(null)
    const [load, withLoad]    = useTask()

    const [saved, [list]] = ConstellationSDK.useWith(
        state => state.documents[rid].searches,
        query => [query.constellations],
    )

    const searches = source?.searches ?? saved

    function remove(index: number) {
        const next = saved.filter((_, position) => position !== index)

        ConstellationSDK.actions.graph.setSearches(rid, next)
    }

    const choose = withLoad(async (other: Constellation.Rid) => {
        const { constellation } = await ConstellationSDK.fetch(ConstellationSDK.query.constellation(other))

        setSource(constellation)
    })

    return (
        <section className='mt-2 border-t px-2 pt-3'>
            <div className='flex items-center justify-between gap-2'>
                <h3 className='type-column-header'>Saved searches</h3>
                <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                        <Button variant='minimal' size='xs' endIcon='caret-down' loading={load.pending}>
                            <span className='max-w-36 truncate'>{source?.name ?? 'This graph'}</span>
                        </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content>
                        <DropdownMenu.Item onSelect={() => setSource(null)}>This graph</DropdownMenu.Item>
                        {list.data?.constellations.filter(item => item.rid !== rid).map(item => (
                            <DropdownMenu.Item key={item.rid} onSelect={() => choose(item.rid)}>
                                {item.name}
                            </DropdownMenu.Item>
                        ))}
                    </DropdownMenu.Content>
                </DropdownMenu.Root>
            </div>
            <ErrorNotice error={list.error ?? load.error} />
            {!searches.length && <p className='type-secondary py-2'>No searches saved in this graph.</p>}
            {searches.map((search, index) => (
                <div key={search.name} className='flex items-center gap-1'>
                    <Button
                        icon='path-search'
                        variant='minimal'
                        className='min-w-0 flex-1 justify-start'
                        onClick={() => onOpen(search)}
                    >
                        <span className='truncate'>{search.name}</span>
                    </Button>
                    {!source && (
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
