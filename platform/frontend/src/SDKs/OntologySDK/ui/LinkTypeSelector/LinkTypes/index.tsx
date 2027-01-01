import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'
import { matchesSearch } from '@/hooks/useSearch'
import { getLinkName } from '../../ObjectFilters/names'
import { Column, ColumnEmpty } from '../Column'
import { LinkTypeSelectorContext } from '../sdk/context'
import { LinkOption } from './LinkOption'

import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType

const PAGE_SIZE = 25



// The link types between the object types on either side.
export function LinkTypes() {

    const [currentTab, count, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.currentTab,
        Object.keys(s.links).length,
        sdk.actions,
    ])

    return (
        <Column title='Via' count={count} onClear={actions.clearLinks}>
            {currentTab === 'all' && <AllLinks />}
            {currentTab === 'selected' && <SelectedLinks />}
        </Column>
    )
}



function AllLinks() {

    const [options, toObjectTypeRids, searchText, direction, query] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.options,
        s.selectors.getTargetObjectTypeRids(s),
        s.searchText,
        s.direction,
        sdk.query,
    ])

    const { fromObjectTypeRids, include = () => true } = options

    const needsTarget = !toObjectTypeRids.length

    const request = Pagination.useScroll(
        offset => query.linkType.list({
            searchText,
            match: {
                type:               'directional',
                direction,
                fromObjectTypeRids,
                toObjectTypeRids,
            },
            includeObjectTypeMetas: true,
            limit: PAGE_SIZE,
            offset,
        }),
        { enabled: !needsTarget },
    )

    return (
        <>
            {needsTarget && <ColumnEmpty icon='link' text='Select a target to see link types.' />}

            <Pagination.QueryResult request={request} skeleton={<LinksSkeleton />}>
                {({ items, pages }) => (
                    <>
                        {!request.hasNextPage && !items.some(({ rid }) => include(rid)) && (
                            <ColumnEmpty icon='search' text='No link types match.' />
                        )}

                        {pages.map((page, index) => (
                            <LinkOptions
                                key={index}
                                linkTypes={page.items.filter(({ rid }) => include(rid))}
                                objectTypes={page.objectTypes}
                            />
                        ))}
                    </>
                )}
            </Pagination.QueryResult>
        </>
    )
}



// What's still ticked, of what was when the tab opened.
function SelectedLinks() {

    const [searchText, links] = LinkTypeSelectorContext.useStore(s => [s.searchText, s.links])

    const [initial] = useState(() => Object.keys(links))

    const [, [linkTypes]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [query.linkType.getMany(initial)],
    )

    const ends = Object.values(linkTypes.data ?? {}).flatMap(({ sides }) => [
        sides.from.objectTypeRid,
        sides.to.objectTypeRid,
    ])

    const [, [objectTypes]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [query.objectType.meta.getMany([...new Set(ends)])],
    )

    if (linkTypes.isLoading || objectTypes.isLoading)
        return <LinksSkeleton />

    const matches = Object.values(linkTypes.data ?? {})
        .filter(link => links[link.rid])
        .filter(link => matchesSearch(`${link.name} ${getLinkName(link, 'both')}`, searchText))

    if (!Object.keys(links).length)
        return <ColumnEmpty icon='link' text='No link types selected: any link counts.' />

    return (
        <>
            <div className='px-3'>
                <ErrorNotice error={linkTypes.error ?? objectTypes.error} />
            </div>
            {!matches.length && <ColumnEmpty icon='search' text='No link types match.' />}
            <LinkOptions linkTypes={matches} objectTypes={objectTypes.data} />
        </>
    )
}



// Left out of the column's width, which fits its content: the skeleton would stretch it across the screen.
function LinksSkeleton() {
    return (
        <div className='contain-inline-size'>
            <ListView.Skeleton checkbox striped={false} count={6} iconClassName='size-5' rowClassName='px-1'
                aria-label='Loading link types'
            />
        </div>
    )
}



interface LinkOptionsProps {
    linkTypes:    LinkType[]
    objectTypes?: Record<ObjectType.Rid, ObjectType.Meta>
}



function LinkOptions({ linkTypes, objectTypes = {} }: LinkOptionsProps) {
    return linkTypes.map(link => (
        <LinkOption
            key={link.rid}
            link={link}
            objectTypes={objectTypes}
        />
    ))
}
