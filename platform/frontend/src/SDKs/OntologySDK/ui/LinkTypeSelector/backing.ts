import { Ontology } from '@quarry/shared/domain'
import { getTypeRids } from '../ObjectFilters/filters'
import type { ChosenLinks } from './sdk/state'

import Filter     = Ontology.Query.Filter
import ObjectType = Ontology.ObjectType

type Link = Filter.LinkedTo.Link

// The filters on the object type that stores a link.
export function getBackingFilters({ backingScope }: Link): Filter.Property[] {

    if (!backingScope)
        return []

    return backingScope.filters.filter(filter => filter.type === 'property')
}



export function withBackingFilters(link: Link, objectTypeRid: ObjectType.Rid, filters: Filter.Property[]): Link {

    const { backingScope: _, ...changed } = link

    if (!filters.length)
        return changed

    const type: Filter = {
        type: 'objectType',
        rids: [objectTypeRid],
    }

    return {
        ...changed,
        backingScope: {
            text:    '',
            filters: [type, ...filters],
        },
    }
}



// Link types stored in the same object type share its filters: Person controls Person, and Person controls Company.
export function getSharedFilters(links: ChosenLinks, objectTypeRid: ObjectType.Rid): Filter.Property[] {

    for (const link of Object.values(links))
        if (link.backingScope && getTypeRids(link.backingScope.filters).includes(objectTypeRid))
            return getBackingFilters(link)

    return []
}
