import { Ontology } from '@quarry/shared/domain'
import type { ObjectFiltersSelectors } from './selectors'

import Filter = Ontology.Query.Filter

// Kept by the owner. Only the filters are changed from here.
export interface State {
    text:    string         // searched for beside the filters, which the counts depend on
    filters: Filter[]       // the user's own

    // What can't be changed or removed: they come before the user's, and narrow them.
    lockedFilters: Filter[]
    readOnly:      boolean       // nothing can be added either

    selectors: ObjectFiltersSelectors
}
