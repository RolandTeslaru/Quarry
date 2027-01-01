import { Ontology } from '@quarry/shared/domain'
import type { LinkTypeSelectorOptions } from './options'
import { selectors, type LinkTypeSelectorSelectors } from './selectors'

import Filter     = Ontology.Query.Filter
import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType

export type Tab = 'all' | 'selected'

// The links to follow: which way, and what each must match.
export type ChosenLinks = Record<LinkType.Rid, Filter.LinkedTo.Link>

export interface State {
    options: LinkTypeSelectorOptions

    currentTab:  Tab
    searchText:  string                 // for both lists
    direction:   LinkType.Direction     // the links to show, seen from the types they start from
    highlighted: string                 // the option the keyboard is on

    targetRids: ObjectType.Rid[]        // the ones ticked, when they're picked here
    links:      ChosenLinks

    selectors: LinkTypeSelectorSelectors
}



export function getInitialState(options: LinkTypeSelectorOptions): State {

    const { toObjectTypeRids = [], links = [] } = options.value ?? {}

    return {
        options,
        currentTab:  'all',
        searchText:  '',
        direction:   'both',
        highlighted: '',
        targetRids:  toObjectTypeRids,
        links:       getChosenLinks(links),
        selectors,
    }
}



export function getChosenLinks(links: Filter.LinkedTo.Link[]): ChosenLinks {

    const chosen: ChosenLinks = {}

    for (const link of links)
        chosen[link.linkTypeRid] = link

    return chosen
}
