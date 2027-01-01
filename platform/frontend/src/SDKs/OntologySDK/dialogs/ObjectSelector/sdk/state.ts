import { Ontology } from '@quarry/shared/domain'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import type { Operator } from './conditions'
import { getInitial, type ObjectSelectorOptions } from './options'
import type { ObjectSelectorActions } from './actions'
import type { ObjectSelectorQueries } from './queries'
import type { ObjectSelectorSelectors } from './selectors'

import OObject     = Ontology.Object
import Quicksearch = Ontology.Query.Quicksearch

export type Tab = 'all' | 'selected'

export interface State {
    options:  ObjectSelectorOptions
    multiple: boolean

    currentTab: Tab
    views:      Record<Tab, Quicksearch.Request>

    chosen: Map<OObject.Rid, OObject.Meta>

    pendingAllSelectionRequest: {
        pending: boolean
        total:   number | null      // once it's counted
        error:   string | null
    }

    inspected:   OObject.Meta | null
    detailsOpen: boolean

    // Objects are ticked with "in". The other operators match them by a condition instead.
    condition: {
        operator: Operator
        value:    string                            // for "contains"
        property: Ontology.Property.ApiName | null  // the key it's on, once it has loaded
        error:    string | null
    }

    selectors: ObjectSelectorSelectors
    query:     ObjectSelectorQueries
    actions:   ObjectSelectorActions
}

// The most "Select all" ticks.
export const SELECT_ALL_LIMIT = 1_000

export const INITIAL_VIEW: Quicksearch.Request = {
    text:    '',
    filters: [],
    page:    FIRST_PAGE,
}

export const INITIAL_ALL_SELECTION_REQUEST: State['pendingAllSelectionRequest'] = {
    pending: false,
    total:   null,
    error:   null,
}



export function getInitialState(options: ObjectSelectorOptions): Omit<State, 'selectors' | 'query' | 'actions'> {

    const { objects, operator, value } = getInitial(options)

    return {
        options,
        multiple:   options.multiple !== false,
        currentTab: 'all',
        views: {
            all: {
                ...INITIAL_VIEW,
                filters: options.filters ?? [],
            },
            selected: INITIAL_VIEW,
        },
        chosen:                     new Map(objects.map(item => [item.rid, item])),
        pendingAllSelectionRequest: INITIAL_ALL_SELECTION_REQUEST,
        inspected:                  null,
        detailsOpen:                false,
        condition: {
            operator,
            value,
            property: null,
            error:    null,
        },
    }
}
