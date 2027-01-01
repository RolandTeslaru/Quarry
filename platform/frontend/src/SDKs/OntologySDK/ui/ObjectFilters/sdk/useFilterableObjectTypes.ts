import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { Ontology } from '@quarry/shared/domain'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectFiltersContext } from './context'



/**
 * The object types there are to filter on. A search names them along with its results, so this asks for what the owner
 * is showing already. The last ones stay while another search loads.
 */
export function useFilterableObjectTypes() {

    const [text, lockedFilters, filters] = ObjectFiltersContext.useStore(s => [s.text, s.lockedFilters, s.filters])

    return useQuery({
        ...OntologySDK.query.object.quickSearch({
            text,
            filters: [...lockedFilters, ...filters],
            page:    FIRST_PAGE,
        }),
        placeholderData: keepPreviousData,
        select:          getObjectTypeRids,
    })
}



function getObjectTypeRids({ objectTypeRids }: Ontology.Query.Quicksearch.Response) {
    return objectTypeRids
}
