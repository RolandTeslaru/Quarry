import { Ontology } from '@quarry/shared/domain'
import { matchesSearch } from '@/hooks/useSearch'
import { getTypeRids } from '@/SDKs/OntologySDK/ui/ObjectFilters/filters'
import type { ObjectCondition } from './conditions'
import { getInitial } from './options'
import { INITIAL_VIEW, type State } from './state'

import OObject     = Ontology.Object
import ObjectType  = Ontology.ObjectType
import Quicksearch = Ontology.Query.Quicksearch

export type ObjectSelectorSelectors = typeof selectors

export const selectors = {

    // Objects can be ticked. Otherwise a condition matches them.
    canChoose({ condition }: State): boolean {
        return condition.operator === 'in'
    },

    // "present" and "missing" only name a condition, so there's no list.
    showsObjects({ condition }: State): boolean {
        return condition.operator === 'in' || condition.operator === 'contains'
    },

    searchText(state: State): string {
        if (selectors.canChoose(state))
            return state.views[state.currentTab].text

        return state.condition.value
    },

    // What the server is asked: the All tab's view, or the objects a condition matches.
    searchRequest(state: State): Quicksearch.Request {
        const { options, views, condition } = state

        if (selectors.canChoose(state))
            return views.all

        const objectTypeRid = selectors.objectTypeRid(state)
        const filters       = [...options.filters ?? []]

        const { operator, value, property } = condition

        if (operator === 'contains' && value && property && objectTypeRid)
            filters.push({
                type: 'property',
                objectTypeRid,
                property,
                operator,
                value,
            })

        return {
            ...INITIAL_VIEW,
            filters,
        }
    },

    // Not until it's known which property a condition is on. It would match everything.
    canSearch({ condition }: State): boolean {
        return condition.operator !== 'contains' || !condition.value || condition.property !== null
    },

    // The one object type the filters name, if it's only one.
    objectTypeRid(state: State): ObjectType.Rid | null {
        const { options, views } = state

        let filters = options.filters ?? []

        if (selectors.canChoose(state))
            filters = views.all.filters

        const rids = getTypeRids(filters)

        return rids.length === 1 ? rids[0] : null
    },

    // The ticked objects, narrowed by the Selected tab's own search and types.
    selectedObjects({ chosen, views }: State): OObject.Meta[] {
        const { text, filters } = views.selected

        const typeRids = new Set(getTypeRids(filters))

        return [...chosen.values()].filter(({ rid, title }) => {
            if (typeRids.size && !typeRids.has(OObject.getTypeRid(rid)))
                return false

            return matchesSearch(title, text) || matchesSearch(OObject.getPrimaryKey(rid), text)
        })
    },

    getCondition({ chosen, condition }: State): ObjectCondition {
        const { operator, value } = condition

        switch (operator) {
            case 'in':
                return {
                    operator,
                    objects: [...chosen.values()],
                }
            case 'contains':
                return {
                    operator,
                    value,
                }
            default:
                return { operator }
        }
    },

    canConfirm(state: State): boolean {
        const { options, multiple, chosen, condition } = state

        // Opened with objects ticked, it can also be confirmed with none.
        if (selectors.canChoose(state))
            return chosen.size > 0 || (multiple && getInitial(options).objects.length > 0)

        return condition.operator !== 'contains' || condition.value.length > 0
    },
}
