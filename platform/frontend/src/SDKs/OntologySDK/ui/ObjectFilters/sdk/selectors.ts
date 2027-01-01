import { Ontology } from '@quarry/shared/domain'
import { getTypeRids } from '../filters'
import type { State } from './state'

import ObjectType = Ontology.ObjectType
import Filter     = Ontology.Query.Filter

const MAX_FILTERS = 32

export type ObjectFiltersSelectors = typeof selectors

export const selectors = {

    // What's shown and sent.
    all(s: State): Filter[] {
        return [...s.lockedFilters, ...s.filters]
    },

    // Those a filter starts from, by its place among all of them.
    before(s: State, step: number): Filter[] {
        return selectors.all(s).slice(0, step)
    },

    objectTypeRids(s: State): ObjectType.Rid[] {
        return getTypeRids(selectors.all(s))
    },

    // The one they start from. Properties and links can only be filtered on with exactly one.
    objectTypeRid(s: State): ObjectType.Rid | null {
        const rids = selectors.objectTypeRids(s)

        return rids.length === 1 ? rids[0] : null
    },

    canAdd(s: State): boolean {
        // With several locked object types, there's nothing left to filter on.
        if (s.readOnly || (s.lockedFilters.length > 0 && !selectors.objectTypeRid(s)))
            return false

        return selectors.all(s).length < MAX_FILTERS
    },
}
