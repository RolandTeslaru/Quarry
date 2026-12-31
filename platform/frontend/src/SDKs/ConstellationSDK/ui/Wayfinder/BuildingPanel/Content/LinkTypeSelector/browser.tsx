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

// Reopening a scrolled list would otherwise fetch each of its pages again.
const STALE_TIME = 5 * 60_000

interface Props {
    types:    Wayfinder.Relationships['types']
    hops:     Hop.Details[]
    chosen:   ReadonlySet<string>
    onToggle: (hop: Hop.Details) => void
}



export function LinkTypeBrowser({ types, hops, chosen, onToggle }: Props) {

    const [search, setSearch]           = useState('')
    const [activeIndex, setActiveIndex] = useState(0)

    const listRef = useRef<HTMLDivElement>(null)
    const request = Pagination.useScroll(
        offset => OntologySDK.query.linkType.list({
            searchText: search,
            match:      getMatch(hops),
            limit:      PAGE_SIZE,
            offset,
        }),
        { enabled: hops.length > 0, staleTime: STALE_TIME },
    )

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



// Only the link types the step can take.
function getMatch(hops: Hop.Details[]): Ontology.API.LinkType.List.Match {

    const backings  = new Set<Ontology.ObjectType.Rid>()
    const endpoints = new Set<Ontology.ObjectType.Rid>()

    for (const { origin, source, target } of hops) {
        // From the object that backs a link, the step reaches one of its endpoints.
        if (origin) {
            backings.add(source)
            endpoints.add(target)
        }
        else
            endpoints.add(source)
    }

    const isFromBackingOnly = hops.every(hop => hop.origin)

    if (isFromBackingOnly)
        return {
            type:                  'backing',
            backingObjectTypeRids: [...backings].sort(),
        }

    return {
        type:           'endpoint',
        objectTypeRids: [...endpoints].sort(),
    }
}
