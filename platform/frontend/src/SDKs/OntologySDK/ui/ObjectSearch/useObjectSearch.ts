import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '../../sdk'



export function useObjectSearch(request: Ontology.Quicksearch.Request, scope?: Ontology.Quicksearch.Filter) {

    // Keep the type catalog subscribed while the next page or search is loading.
    const results = useQuery({
        ...OntologySDK.query.object.quickSearch(request),
        placeholderData: keepPreviousData,
    })

    const typeRids = scope?.type === 'objectType' ? scope.rids : results.data?.objectTypeRids ?? []
    const first    = request.filters[0]
    const selected = first?.type === 'objectType' && first.rids.length === 1 ? first.rids[0] : null

    const [, [types, selection]] = OntologySDK.useWith(
        () => null,
        query => [
            {
                ...query.objectType.meta.getMany(typeRids),
                enabled: typeRids.length > 0,
            },
            query.objectType.get(selected),
        ],
    )

    return {
        results,
        types,
        selected,
        selection,
    }
}
