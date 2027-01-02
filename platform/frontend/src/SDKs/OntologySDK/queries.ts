import { keepPreviousData, type InfiniteData } from '@tanstack/react-query'
import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import type { OntologyActions } from './actions'

import API         = Ontology.API
import OObject     = Ontology.Object
import Quicksearch = Ontology.Query.Quicksearch

// Types change from other tabs and users: always refetched on mount.
const TYPES_STALE_TIME       = 0
const INITIALIZATION_POLL_MS = 2_000

type ObjectTypePage  = API.ObjectType.List.Response
type ObjectTypePages = ObjectTypePage | InfiniteData<ObjectTypePage>

export const FIRST_PAGE = Quicksearch.Request.shape.page.parse({})



export function getOntologyQueries(actions: OntologyActions) {

    return {
        // Every query about object types, link types or action types: the key prefixes to invalidate after a write.
        objectTypes: {
            queryKey: ['ontology', 'objectTypes'] as const,
        },

        objectTypeLists: {
            queryKey: ['ontology', 'objectTypes', 'list'] as const,
        },

        linkTypes: {
            queryKey: ['ontology', 'linkTypes'] as const,
        },

        actionTypes: {
            queryKey: ['ontology', 'actionTypes'] as const,
        },

        objectType: {
            list: (request: z.input<typeof API.ObjectType.List.Request>) => ({
                queryKey:        ['ontology', 'objectTypes', 'list', request] as const,
                queryFn:         () => actions.objectType.list(request),
                staleTime:       TYPES_STALE_TIME,
                placeholderData: keepPreviousData,
                refetchInterval: ({ state }: { state: { data?: ObjectTypePages } }) => getPollInterval(state.data),
            }),

            get: (rid: Ontology.ObjectType.Rid | null) => ({
                queryKey:        ['ontology', 'objectTypes', 'one', rid] as const,
                queryFn:         () => actions.objectType.get(rid!),
                staleTime:       TYPES_STALE_TIME,
                enabled:         rid !== null,
                refetchInterval: ({ state }: { state: { data?: Ontology.ObjectType } }) => {
                    return state.data?.initialization === 'pending' ? INITIALIZATION_POLL_MS : false
                },
            }),

            // Under the link types' key: a new link makes new neighbors.
            getNeighbors: (request: API.ObjectType.GetNeighbors.Request) => ({
                queryKey:  ['ontology', 'linkTypes', 'neighbors', request] as const,
                queryFn:   () => actions.objectType.getNeighbors(request),
                staleTime: TYPES_STALE_TIME,
            }),

            // `actions.objectType.followIndexation` keeps it live while it's on screen.
            getIndexation: (rid: Ontology.ObjectType.Rid) => ({
                queryKey: ['ontology', 'objectTypes', 'one', rid, 'indexation'] as const,
                queryFn:  () => actions.objectType.getIndexation(rid),
            }),

            meta: {
                getMany: (rids: Ontology.ObjectType.Rid[]) => ({
                    queryKey:  ['ontology', 'objectTypes', 'meta', rids] as const,
                    queryFn:   () => actions.objectType.meta.getMany(rids),
                    staleTime: TYPES_STALE_TIME,
                }),
            },
        },

        linkType: {
            list: (request: z.input<typeof API.LinkType.List.Request>) => ({
                queryKey:        ['ontology', 'linkTypes', 'list', request] as const,
                queryFn:         () => actions.linkType.list(request),
                staleTime:       TYPES_STALE_TIME,
                placeholderData: keepPreviousData,
            }),

            get: (rid: Ontology.LinkType.Rid) => ({
                queryKey:  ['ontology', 'linkTypes', 'one', rid] as const,
                queryFn:   () => actions.linkType.get(rid),
                staleTime: TYPES_STALE_TIME,
            }),

            getMany: (rids: Ontology.LinkType.Rid[]) => ({
                queryKey:  ['ontology', 'linkTypes', 'many', rids] as const,
                queryFn:   () => actions.linkType.getMany(rids),
                enabled:   rids.length > 0,
                staleTime: TYPES_STALE_TIME,
            }),
        },

        actionType: {
            list: (request: z.input<typeof API.ActionType.List.Request>) => ({
                queryKey:        ['ontology', 'actionTypes', 'list', request] as const,
                queryFn:         () => actions.actionType.list(request),
                staleTime:       TYPES_STALE_TIME,
                placeholderData: keepPreviousData,
            }),
        },

        object: {
            quickSearch: (request: Quicksearch.Request) => ({
                queryKey:  ['ontology', 'quick-search', request] as const,
                queryFn:   () => actions.object.quickSearch(request),
                staleTime: 0,
            }),

            getFilterCounts: (request: Quicksearch.FilterCounts.Request) => ({
                queryKey:  ['ontology', 'filter-counts', request] as const,
                queryFn:   () => actions.object.getFilterCounts(request),
                enabled:   request.filters.length > 0,
                staleTime: 0,
            }),

            getFilterValues: (request: Quicksearch.FilterValues.Request) => ({
                queryKey:  ['ontology', 'filter-values', request] as const,
                queryFn:   () => actions.object.getFilterValues(request),
                staleTime: 0,
            }),

            runSql: (request: Ontology.Query.SQL.Request) => ({
                queryKey:             ['ontology', 'query', request] as const,
                queryFn:              () => actions.object.runSql(request),
                enabled:              Boolean(request.sql),
                staleTime:            0,
                refetchOnWindowFocus: false,
                refetchOnReconnect:   false,
            }),

            get: (rid: OObject.Rid | null) => ({
                queryKey:  ['ontology', 'object', rid] as const,
                queryFn:   () => actions.object.get(rid!),
                enabled:   rid !== null,
                staleTime: 0,
            }),

            meta: {
                getMany: (rids: OObject.Rid[]) => ({
                    queryKey:  ['ontology', 'object-metas', rids] as const,
                    queryFn:   () => actions.object.meta.getMany(rids),
                    enabled:   rids.length > 0,
                    staleTime: 0,
                }),
            },

            group: (request: API.Object.Group.Request) => ({
                queryKey:  ['ontology', 'object-groups', request] as const,
                queryFn:   () => actions.object.group(request),
                staleTime: 0,
            }),
        },

        wayfinder: {
            getRelationships: {
                queryKey:  ['ontology', 'wayfinder', 'relationships'] as const,
                queryFn:   () => actions.wayfinder.getRelationships(),
                staleTime: 0,
            },

            hydrateGraph: (request: API.Wayfinder.HydrateGraph.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'graph', request] as const,
                queryFn:   () => actions.wayfinder.hydrateGraph(request),
                staleTime: 0,
            }),

            getNeighbors: (request: API.Wayfinder.GetNeighbors.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'neighbors', request] as const,
                queryFn:   () => actions.wayfinder.getNeighbors(request),
                enabled:   request.starts.length > 0,
                staleTime: 0,
            }),

            getLinks: (request: API.Wayfinder.GetLinks.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'links', request] as const,
                queryFn:   () => actions.wayfinder.getLinks(request),
                staleTime: 0,
            }),

            getSharedNeighbors: (request: API.Wayfinder.GetSharedNeighbors.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'shared-neighbors', request] as const,
                queryFn:   () => actions.wayfinder.getSharedNeighbors(request),
                staleTime: 0,
            }),

            getShortestPaths: (request: API.Wayfinder.GetShortestPaths.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'shortest-paths', request] as const,
                queryFn:   () => actions.wayfinder.getShortestPaths(request),
                staleTime: 0,
            }),

            getPaths: (request: API.Wayfinder.GetPaths.Request) => ({
                queryKey:  ['ontology', 'wayfinder', 'paths', request] as const,
                queryFn:   () => actions.wayfinder.getPaths(request),
                staleTime: 0,
            }),
        },
    }
}



// Refetches while a type is still initializing, which nothing announces, on a table's one page or a scrolled list's pages.
function getPollInterval(data: ObjectTypePages | undefined): number | false {

    if (!data)
        return false

    const pages = 'pages' in data ? data.pages : [data]

    const pending = pages.some(page => {
        return page.items.some(type => type.initialization === 'pending')
    })

    return pending ? INITIALIZATION_POLL_MS : false
}
