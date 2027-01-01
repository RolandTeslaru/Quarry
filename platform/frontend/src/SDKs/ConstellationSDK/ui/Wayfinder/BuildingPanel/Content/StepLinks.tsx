import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { LinkTypeSelector, type LinkTypeSelection } from '@/SDKs/OntologySDK/ui/LinkTypeSelector'
import { getBackingFilters, withBackingFilters } from '@/SDKs/OntologySDK/ui/LinkTypeSelector/backing'
import { number } from '@/utils/format'

import Filter     = Ontology.Query.Filter
import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType
import Wayfinder  = Ontology.Wayfinder
import Hop        = Ontology.Wayfinder.Hop

// What picking links changes on a step.
export interface StepLinksChange extends Pick<Wayfinder.Step, 'types' | 'filters'> {
    hops: Hop.Details[]
}

interface Props {
    // The ways the step can go, whatever it follows.
    hops:     Hop.Details[]
    value:    Wayfinder.Step
    onChange: (changes: StepLinksChange) => void
}



// The links a step follows. The object types they lead to are picked here too, until the step's card has some.
export function StepLinks({ hops, value, onChange }: Props) {

    const [open, setOpen] = useState(false)

    // A link stored in an object is followed between its ends, never from that object.
    const available          = hops.filter(hop => !hop.origin)
    const linkTypeRids       = new Set(available.map(hop => hop.linkTypeRid))
    const fromObjectTypeRids = [...new Set(available.map(hop => hop.source))].sort()

    let fixedTypes: ObjectType.Rid[] | undefined

    if (value.types.length)
        fixedTypes = value.types

    function handleChange({ toObjectTypeRids, links }: LinkTypeSelection) {
        onChange({
            types:   fixedTypes ?? toObjectTypeRids,
            hops:    getHops(links, available),
            filters: [
                ...value.filters.filter(filter => filter.on === 'object'),
                ...getConditions(links),
            ],
        })
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <Button icon='link' size='sm' endIcon='caret-down' className='max-w-full rounded-full'
                    disabled={!available.length}
                >
                    <span className='truncate'>{getLabel(value, hops)}</span>
                </Button>
            </Popover.Trigger>

            <Popover.Content
                side='left'
                sideOffset={10}
                collisionPadding={12}
                className='w-max max-w-[calc(100vw-1.5rem)] p-0'
                // A filter can open a dialog to choose objects in, which takes the focus.
                onFocusOutside={event => event.preventDefault()}
            >
                <LinkTypeSelector
                    title='Link types'
                    fromObjectTypeRids={fromObjectTypeRids}
                    toObjectTypeRids={fixedTypes}
                    include={rid => linkTypeRids.has(rid)}
                    value={{
                        toObjectTypeRids: [],
                        links:            getLinks(value, available),
                    }}
                    onChange={handleChange}
                    onClose={() => setOpen(false)}
                />
            </Popover.Content>
        </Popover.Root>
    )
}



function getLabel({ hops: chosen, filters }: Wayfinder.Step, hops: Hop.Details[]): string {

    const keys         = new Set(chosen.map(Hop.getKey))
    const linkTypeRids = new Set(chosen.map(hop => hop.linkTypeRid))
    const names        = new Set(hops.filter(hop => keys.has(Hop.getKey(hop))).map(hop => hop.name))
    const conditions   = filters.filter(filter => filter.on === 'link').length

    let label = 'Any link type'

    if (linkTypeRids.size === 1)
        label = [...names].join(' / ') || 'Unavailable link type'

    if (linkTypeRids.size > 1)
        label = `${number(linkTypeRids.size)} link types`

    if (conditions === 1)
        label += ' · 1 filter'

    if (conditions > 1)
        label += ` · ${number(conditions)} filters`

    return label
}



const DIRECTIONS: Record<LinkType.SideKey, LinkType.Direction> = {
    from: 'forward',
    to:   'reverse',
}



// A step has a hop for each way it takes a link, and its filters by the object type that stores the links.
function getLinks({ hops, filters }: Wayfinder.Step, available: Hop.Details[]): Filter.LinkedTo.Link[] {

    const links: Record<LinkType.Rid, Filter.LinkedTo.Link> = {}

    for (const { linkTypeRid, side, origin } of hops) {
        if (origin)
            continue

        let direction = DIRECTIONS[side]

        if (links[linkTypeRid])
            direction = 'both'

        links[linkTypeRid] = {
            linkTypeRid,
            direction,
        }
    }

    for (const { linkTypeRid, intermediary } of available) {
        const link = links[linkTypeRid]

        if (!link || !intermediary)
            continue

        const conditions = filters
            .filter(filter => filter.on === 'link' && filter.objectTypeRid === intermediary)
            .map(({ on: _, ...filter }) => filter)

        links[linkTypeRid] = withBackingFilters(link, intermediary, conditions)
    }

    return Object.values(links)
}



function getHops(links: Filter.LinkedTo.Link[], available: Hop.Details[]): Hop.Details[] {

    const keys = new Set<string>()

    for (const { linkTypeRid, direction } of links)
        for (const side of LinkType.getSides(direction))
            keys.add(Hop.getKey({
                linkTypeRid,
                side,
            }))

    return available.filter(hop => keys.has(Hop.getKey(hop)))
}



// Links stored in the same object type have the same filters, which the step keeps once.
function getConditions(links: Filter.LinkedTo.Link[]): Wayfinder.Condition[] {

    const byObjectType: Record<ObjectType.Rid, Filter.Property[]> = {}

    for (const link of links)
        for (const filter of getBackingFilters(link))
            byObjectType[filter.objectTypeRid] = getBackingFilters(link)

    return Object.values(byObjectType).flat().map(filter => ({
        ...filter,
        on: 'link',
    }))
}
