import { Ontology } from '@quarry/shared/domain'
import type { OntologyActions } from './actions'

import API         = Ontology.API.Wayfinder
import Quicksearch = Ontology.Quicksearch

export const FIRST_PAGE = Quicksearch.Request.shape.page.parse({})



export function getObjectQueries(actions: OntologyActions) {

    return {
        quickSearch: (request: Quicksearch.Request) => ({
            queryKey:  ['ontology', 'quick-search', request] as const,
            queryFn:   () => actions.query.quickSearch(request),
            staleTime: 0,
        }),

        filterCounts: (request: Quicksearch.FilterCounts.Request) => ({
            queryKey:  ['ontology', 'filter-counts', request] as const,
            queryFn:   () => actions.query.getFilterCounts(request),
            enabled:   request.filters.length > 0,
            staleTime: 0,
        }),

        filterValues: (request: Quicksearch.FilterValues.Request) => ({
            queryKey:  ['ontology', 'filter-values', request] as const,
            queryFn:   () => actions.query.getFilterValues(request),
            staleTime: 0,
        }),

        sql: (request: Ontology.Query.Request) => ({
            queryKey:             ['ontology', 'query', request] as const,
            queryFn:              () => actions.query.sql(request),
            enabled:              Boolean(request.sql),
            staleTime:            0,
            refetchOnWindowFocus: false,
            refetchOnReconnect:   false,
        }),

        wayfinder: {
            relationships: {
                queryKey:  ['ontology', 'wayfinder', 'relationships'] as const,
                queryFn:   () => actions.wayfinder.getRelationships(),
                staleTime: 0,
            },

            graph: (request: API.HydrateGraph.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'graph', request] as const,
                queryFn:   () => actions.wayfinder.hydrateGraph(request),
                staleTime: 0,
            }),

            objects: (request: API.GetObjects.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'objects', request] as const,
                queryFn:   () => actions.wayfinder.getObjects(request),
                enabled:   request.starts.length > 0,
                staleTime: 0,
            }),

            neighbors: (request: API.GetNeighbors.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'neighbors', request] as const,
                queryFn:   () => actions.wayfinder.getNeighbors(request),
                enabled:   request.starts.length > 0,
                staleTime: 0,
            }),

            links: (request: API.GetLinks.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'links', request] as const,
                queryFn:   () => actions.wayfinder.getLinks(request),
                staleTime: 0,
            }),

            sharedNeighbors: (request: API.GetSharedNeighbors.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'shared-neighbors', request] as const,
                queryFn:   () => actions.wayfinder.getSharedNeighbors(request),
                staleTime: 0,
            }),

            shortestPaths: (request: API.GetShortestPaths.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'shortest-paths', request] as const,
                queryFn:   () => actions.wayfinder.getShortestPaths(request),
                staleTime: 0,
            }),

            paths: (request: API.GetPaths.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'paths', request] as const,
                queryFn:   () => actions.wayfinder.getPaths(request),
                staleTime: 0,
            }),
        },
    }
}
