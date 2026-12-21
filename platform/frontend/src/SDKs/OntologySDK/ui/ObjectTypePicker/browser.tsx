import { useRef, useState, type KeyboardEvent } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import type { Ontology } from '@quarry/shared/domain'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { OntologySDK } from '../../sdk'
import { MetaList } from './list'
import { Preview } from './preview'

const SEARCH_DELAY = 200

interface Props {
    value:    string | ReadonlySet<Ontology.ObjectType.Rid>
    include?: (rid: Ontology.ObjectType.Rid) => boolean
    onChoose: (rid: Ontology.ObjectType.Rid) => void
}



export function ObjectTypeBrowser({ value, include, onChoose }: Props) {

    const [initial] = useState(value)

    const [search, setSearch]           = useState('')
    const [activeIndex, setActiveIndex] = useState(0)

    const listRef = useRef<HTMLDivElement>(null)
    const request = useInfiniteQuery(OntologySDK.query.objectTypeMetas(search))

    const types = request.data?.pages.flatMap(page => page.objectTypes) ?? []
    const metas = include ? types.filter(type => include(type.rid)) : types

    // Keep the original choices first without moving rows as the user checks them.
    if (typeof initial !== 'string')
        metas.sort((a, b) => Number(initial.has(b.rid)) - Number(initial.has(a.rid)))

    const active = metas[activeIndex]

    function searchTypes(text: string) {
        setSearch(text.trim())
        setActiveIndex(0)
    }

    function moveActive(next: number) {
        const index = Math.max(0, Math.min(next, metas.length - 1))

        setActiveIndex(index)
        listRef.current?.querySelector(`[data-index='${index}']`)?.scrollIntoView({ block: 'nearest' })
    }

    function keyDown(event: KeyboardEvent<HTMLInputElement>) {
        switch (event.key) {
            case 'ArrowDown':
                event.preventDefault()
                moveActive(activeIndex + 1)
                break

            case 'ArrowUp':
                event.preventDefault()
                moveActive(activeIndex - 1)
                break

            case 'Enter':
                event.preventDefault()

                if (active)
                    onChoose(active.rid)

                break
        }
    }

    return (
        <>
            <SearchInput
                autoFocus
                variant='ghost-no-focus'
                size='sm'
                wrapperClassName='mx-1 my-1.5 shrink-0'
                aria-label='Search object types'
                placeholder='Search object types…'
                delay={SEARCH_DELAY}
                onSearch={searchTypes}
                onKeyDown={keyDown}
            />

            <div className='grid min-h-0 flex-1 grid-cols-2 overflow-hidden rounded-b-lg border-t'>
                <MetaList
                    ref={listRef}
                    request={request}
                    metas={metas}
                    activeIndex={activeIndex}
                    value={value}
                    onActive={setActiveIndex}
                    onChoose={onChoose}
                />

                <Preview rid={active?.rid ?? null} />
            </div>
        </>
    )
}
