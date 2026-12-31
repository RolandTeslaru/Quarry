import { useRef, useState, type KeyboardEvent } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Pagination } from '@/components/Pagination'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { LinkTypeList, type Row } from './list'
import { Preview } from './preview'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

const SEARCH_DELAY = 200
const PAGE_SIZE    = 10     // a link type can take up to four rows

interface Props {
    types:    Wayfinder.Relationships['types']
    hops:     Hop.Details[]
    chosen:   ReadonlySet<string>
    onToggle: (hop: Hop.Details) => void
}



export function LinkTypeBrowser({ types, hops, chosen, onToggle }: Props) {

    const [search, setSearch]           = useState('')
    const [activeIndex, setActiveIndex] = useState(0)

    // Only link types that use an object type the step can set out from.
    const [sources] = useState(() => [...new Set(hops.map(hop => hop.source))].sort())

    const listRef = useRef<HTMLDivElement>(null)
    const request = Pagination.useScroll(offset => OntologySDK.query.linkTypeSearch({
        query:          search,
        objectTypeRids: sources,
        limit:          PAGE_SIZE,
        offset,
    }))

    const linkTypes = request.data?.pages.flatMap(page => page.linkTypes) ?? []

    // A link type has a row for each direction the step can take it.
    const rows = linkTypes.flatMap((linkType): Row[] => hops
        .filter(hop => hop.linkTypeRid === linkType.rid)
        .map(hop => ({ hop, linkType })),
    )

    const active = rows[activeIndex]

    function searchLinkTypes(text: string) {
        setSearch(text.trim())
        setActiveIndex(0)
    }

    function moveActive(next: number) {
        const index = Math.max(0, Math.min(next, rows.length - 1))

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
                    onToggle(active.hop)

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
                aria-label='Search link types'
                placeholder='Search link types…'
                delay={SEARCH_DELAY}
                onSearch={searchLinkTypes}
                onKeyDown={keyDown}
            />

            <div className='grid min-h-0 flex-1 grid-cols-2 overflow-hidden border-t'>
                <LinkTypeList
                    ref={listRef}
                    request={request}
                    types={types}
                    rows={rows}
                    activeIndex={activeIndex}
                    chosen={chosen}
                    onActive={setActiveIndex}
                    onToggle={onToggle}
                />

                <Preview types={types} row={active} />
            </div>
        </>
    )
}
