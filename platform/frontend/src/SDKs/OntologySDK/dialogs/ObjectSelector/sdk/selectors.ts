import { Ontology } from '@quarry/shared/domain'
import { matchesSearch } from '@/hooks/useSearch'
import { getTypeRids } from '@/SDKs/OntologySDK/ui/ObjectFilters/filters'
import { selectors as filterSelectors } from '@/SDKs/OntologySDK/ui/ObjectFilters/sdk/selectors'
import type { State as ObjectFilters } from '@/SDKs/OntologySDK/ui/ObjectFilters/sdk/state'
import type { ObjectCondition } from './conditions'
import { getInitial } from './options'
import { getObjectTypeRids } from './queries'
import { INITIAL_VIEW, type State } from './state'

import Filter      = Ontology.Query.Filter
import OObject     = Ontology.Object
import ObjectType  = Ontology.ObjectType
import Quicksearch = Ontology.Query.Quicksearch

const NONE: Filter[] = []

// Each view's request, for as long as the view is there.
const requests = new WeakMap<Quicksearch.Request, Quicksearch.Request>()

export type ObjectSelectorSelectors = typeof selectors

export const selectors = {

    // Objects can be ticked. Otherwise a condition matches them.
    canChoose(s: State): boolean {
        return s.condition.operator === 'in'
    },

    // "present" and "missing" only name a condition, so there's no list.
    showsObjects(s: State): boolean {
        return s.condition.operator === 'in' || s.condition.operator === 'contains'
    },

    searchText(s: State): string {
        if (selectors.canChoose(s))
            return s.views[s.currentTab].text

        return s.condition.value
    },

    // What the server is asked: the All tab's view, or the objects a condition matches.
    searchRequest(s: State): Quicksearch.Request {
        const { all }       = s.views
        const lockedFilters = selectors.lockedFilters(s)

        if (!selectors.canChoose(s))
            return {
                ...INITIAL_VIEW,
                filters: lockedFilters,
            }

        // The same one until the view changes, so a tick doesn't look like another search.
        let request = requests.get(all)

        if (!request) {
            request = {
                ...all,
                filters: [...lockedFilters, ...all.filters],
            }

            requests.set(all, request)
        }

        return request
    },

    // What the dialog was opened with, and the filter a condition makes.
    lockedFilters(s: State): Filter[] {
        const { filters: lockedFilters = NONE } = s.options
        const { operator, value, property }     = s.condition

        const [objectTypeRid] = getTypeRids(lockedFilters)

        if (operator !== 'contains' || !value || !property || !objectTypeRid)
            return lockedFilters

        return [
            ...lockedFilters,
            {
                type: 'property',
                objectTypeRid,
                property,
                operator,
                value,
            },
        ]
    },

    // The part of this that the All tab's filters are about.
    allFilters(s: State): ObjectFilters {
        const { text, filters } = s.views.all

        const canChoose = selectors.canChoose(s)

        return {
            text:          canChoose ? text : '',
            filters:       canChoose ? filters : NONE,
            lockedFilters: selectors.lockedFilters(s),
            readOnly:      !canChoose,
            selectors:     filterSelectors,
        }
    },

    // And the Selected tab's. The ticked objects are narrowed on their own.
    selectedFilters(s: State): ObjectFilters {
        const { text, filters } = s.views.selected

        return {
            text,
            filters,
            lockedFilters: NONE,
            readOnly:      false,
            selectors:     filterSelectors,
        }
    },

    // Not until it's known which property a condition is on. It would match everything.
    canSearch(s: State): boolean {
        const { operator, value, property } = s.condition

        return operator !== 'contains' || !value || property !== null
    },

    // The one object type the filters name, if it's only one.
    objectTypeRid(s: State): ObjectType.Rid | null {
        const rids = getTypeRids(selectors.searchRequest(s).filters)

        return rids.length === 1 ? rids[0] : null
    },

    // The ticked objects, narrowed by the Selected tab's own search and types.
    selectedObjects(s: State): OObject.Meta[] {
        const { text, filters } = s.views.selected

        const typeRids = new Set(getTypeRids(filters))

        return [...s.chosen.values()].filter(({ rid, title }) => {
            if (typeRids.size && !typeRids.has(OObject.getTypeRid(rid)))
                return false

            return matchesSearch(title, text) || matchesSearch(OObject.getPrimaryKey(rid), text)
        })
    },

    // The ticked objects' types, and those already narrowed to: unticking a type's last object keeps it there to undo.
    selectedTypeRids(s: State): ObjectType.Rid[] {
        return [...new Set([
            ...getTypeRids(s.views.selected.filters),
            ...getObjectTypeRids(s.chosen.values()),
        ])]
    },

    getCondition(s: State): ObjectCondition {
        const { operator, value } = s.condition

        switch (operator) {
            case 'in':
                return {
                    operator,
                    objects: [...s.chosen.values()],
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

    canConfirm(s: State): boolean {
        const { options, multiple, chosen, condition } = s

        // Opened with objects ticked, it can also be confirmed with none.
        if (selectors.canChoose(s))
            return chosen.size > 0 || (multiple && getInitial(options).objects.length > 0)

        return condition.operator !== 'contains' || condition.value.length > 0
    },
}
