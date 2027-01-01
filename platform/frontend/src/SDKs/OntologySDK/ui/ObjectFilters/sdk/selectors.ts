import { Ontology } from '@quarry/shared/domain'
import { getTypeRids } from '../filters'
import type { State } from './state'

import ObjectType = Ontology.ObjectType
import Filter     = Ontology.Query.Filter

const MAX_FILTERS = 32

export type ObjectFiltersSelectors = typeof selectors

export const selectors = {

    // What's shown and sent.
    all({ lockedFilters, filters }: State): Filter[] {
        return [...lockedFilters, ...filters]
    },

    // Those a filter starts from, by its place among all of them.
    before(state: State, step: number): Filter[] {
        return selectors.all(state).slice(0, step)
    },

    objectTypeRids(state: State): ObjectType.Rid[] {
        return getTypeRids(selectors.all(state))
    },

    // The one they start from. Properties and links can only be filtered on with exactly one.
    objectTypeRid(state: State): ObjectType.Rid | null {
        const rids = selectors.objectTypeRids(state)

        return rids.length === 1 ? rids[0] : null
    },

    canAdd(state: State): boolean {
        const { lockedFilters, readOnly } = state

        // With several locked object types, there's nothing left to filter on.
        if (readOnly || (lockedFilters.length > 0 && !selectors.objectTypeRid(state)))
            return false

        return selectors.all(state).length < MAX_FILTERS
    },
}
