import { Ontology } from '@quarry/shared/domain'
import { getTypeRids } from '../filters'
import type { State } from './state'

import ObjectType = Ontology.ObjectType
import Filter     = Ontology.Query.Filter

// Only `filters` can be changed: what an owner writes to may have nothing else. Positions are among those.
export const reducers = {

    // Replaces the filter at a position, or adds one when it's after the last.
    set(s: State, position: number, filter: Filter): void {
        s.filters[position] = filter
    },

    // The other filters depend on the object types, so they go with them.
    remove(s: State, position: number): void {
        if (s.filters[position].type === 'objectType')
            s.filters.length = 0
        else
            s.filters.splice(position, 1)
    },

    setObjectTypes(s: State, rids: ObjectType.Rid[]): void {
        s.filters.length = 0

        if (rids.length)
            s.filters.push({
                type: 'objectType',
                rids,
            })
    },

    toggleObjectType(s: State, rid: ObjectType.Rid): void {

        const rids = new Set(getTypeRids(s.filters))

        if (rids.has(rid))
            rids.delete(rid)
        else
            rids.add(rid)

        reducers.setObjectTypes(s, [...rids])
    },

    clear(s: State): void {
        s.filters.length = 0
    },
}
