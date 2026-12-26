import { keepPreviousData, type InfiniteData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import type { Ontology } from '@quarry/shared/domain'
import { BaseSDK } from '../core/BaseSDK'
import { OntologyActions } from './actions'
import { getObjectQueries } from './queries'
import { _createOntologyDialogs_, type _OntologySDKDialogs } from './dialogs'

// Types change from other tabs and users: always refetched on mount.
const TYPES_STALE_TIME        = 0
const INITIALIZATION_POLL_MS = 2_000

// A picker's page: enough to fill its list and start scrolling. A link type is up to four rows of it.
const META_PAGE_SIZE             = 50
const LINK_TYPE_SEARCH_PAGE_SIZE = 10

// Reopening a scrolled list would otherwise fetch each of its pages again.
const LINK_TYPE_SEARCH_STALE_TIME = 5 * 60_000

type MetaPages = InfiniteData<Ontology.API.ObjectType.List.Response>

@SDK('Ontology')
export class OntologySDKImpl extends BaseSDK<OntologySDK.State> {

    public readonly useStore: BaseSDK.Store<OntologySDK.State> = createWithEqualityFn(
        immer<OntologySDK.State>(() => ({})),
        shallow,
    )

    public readonly actions: OntologySDK.Actions = new OntologyActions(this)

    public readonly dialogs: OntologySDK.Dialogs = _createOntologyDialogs_()

    public override readonly query = {
        ...getObjectQueries(this.actions),

        /** Every object type query — pages of metas, metas by RID, single ones — the key prefix to invalidate after a write. */
        objectTypes: {
            queryKey: ['ontology', 'objectTypes'] as const,
        },
        // A picker's list, a page at a time as it scrolls; under objectTypes' key, so a create refreshes it.
        objectTypeMetas: (search: string) => ({
            queryKey:         ['ontology', 'objectTypes', 'meta', search] as const,
            queryFn:          ({ pageParam }: { pageParam: number }) => {
                return this.actions.objectType.list({
                    query:  search,
                    limit:  META_PAGE_SIZE,
                    offset: pageParam,
                })
            },
            initialPageParam: 0,
            refetchInterval:  ({ state }: { state: { data?: MetaPages } }) => {
                const pending = state.data?.pages.some(page =>
                    page.objectTypes.some(type => type.initialization === 'pending'),
                )

                return pending ? INITIALIZATION_POLL_MS : false
            },
            getNextPageParam: (page: Ontology.API.ObjectType.List.Response) => page.nextOffset,
            staleTime:        TYPES_STALE_TIME,
        }),
        /** A page of object types. The last page stays until the next one is in. */
        objectTypePage: (request: Ontology.API.ObjectType.List.Request) => ({
            queryKey:        ['ontology', 'objectTypes', 'page', request] as const,
            queryFn:         () => this.actions.objectType.list(request),
            staleTime:       TYPES_STALE_TIME,
            placeholderData: keepPreviousData,
            refetchInterval: ({ state }: { state: { data?: Ontology.API.ObjectType.List.Response } }) => {
                const pending = state.data?.objectTypes.some(type => type.initialization === 'pending')

                return pending ? INITIALIZATION_POLL_MS : false
            },
        }),
        /** These object types as meta, by RID: the ones a list of link or action types names. */
        objectTypeMetasByRid: (rids: Ontology.ObjectType.Rid[]) => ({
            queryKey:  ['ontology', 'objectTypes', 'meta', 'by-rid', rids] as const,
            queryFn:   () => this.actions.objectType.getMetas(rids),
            staleTime: TYPES_STALE_TIME,
        }),
        /**
         * Its indexation pipeline, as Holocron keeps it; under the object type's key. Kept live by
         * `actions.objectType.followIndexation` while it's on screen.
         */
        indexation: (rid: Ontology.ObjectType.Rid) => ({
            queryKey: ['ontology', 'objectTypes', 'one', rid, 'indexation'] as const,
            queryFn:  () => this.actions.objectType.getIndexation(rid),
        }),

        objectType: (rid: Ontology.ObjectType.Rid | null) => ({
            queryKey:        ['ontology', 'objectTypes', 'one', rid] as const,
            queryFn:         () => this.actions.objectType.get(rid!),
            staleTime:       TYPES_STALE_TIME,
            enabled:         rid !== null,
            refetchInterval: ({ state }: { state: { data?: Ontology.ObjectType } }) => {
                return state.data?.initialization === 'pending' ? INITIALIZATION_POLL_MS : false
            },
        }),
        /** One object type's link types, from either side; under linkTypes' key, so a create refreshes it. */
        objectTypeLinkTypes: (rid: Ontology.ObjectType.Rid) => ({
            queryKey:  ['ontology', 'linkTypes', 'of', rid] as const,
            queryFn:   () => this.actions.objectType.getLinkTypes(rid),
            staleTime: TYPES_STALE_TIME,
        }),
        /** One object type's action types; under actionTypes' key, so a create refreshes it. */
        objectTypeActionTypes: (rid: Ontology.ObjectType.Rid) => ({
            queryKey:  ['ontology', 'actionTypes', 'of', rid] as const,
            queryFn:   () => this.actions.objectType.getActionTypes(rid),
            staleTime: TYPES_STALE_TIME,
        }),
        /** Every link type query: the key prefix to invalidate after a write. */
        linkTypes: {
            queryKey: ['ontology', 'linkTypes'] as const,
        },
        /** Every link type that uses this object type, on either side or as the intermediary. */
        linkTypesUsing: (rid: Ontology.ObjectType.Rid) => ({
            queryKey:  ['ontology', 'linkTypes', 'using', rid] as const,
            queryFn:   () => this.actions.linkType.getAllUsing([rid]),
            staleTime: TYPES_STALE_TIME,
        }),
        /** A page of link types. The last page stays until the next one is in. */
        linkTypePage: (request: Ontology.API.LinkType.List.Request) => ({
            queryKey:        ['ontology', 'linkTypes', 'page', request] as const,
            queryFn:         () => this.actions.linkType.listWithObjectTypes(request),
            staleTime:       TYPES_STALE_TIME,
            placeholderData: keepPreviousData,
        }),
        // A picker's list, a page at a time as it scrolls; under linkTypes' key, so a create refreshes it.
        linkTypeSearch: (search: string, objectTypeRids: Ontology.ObjectType.Rid[]) => ({
            queryKey:         ['ontology', 'linkTypes', 'search', search, objectTypeRids] as const,
            queryFn:          ({ pageParam }: { pageParam: number }) => {
                return this.actions.linkType.list({
                    query:  search,
                    objectTypeRids,
                    limit:  LINK_TYPE_SEARCH_PAGE_SIZE,
                    offset: pageParam,
                })
            },
            initialPageParam: 0,
            getNextPageParam: (page: Ontology.API.LinkType.List.Response) => page.nextOffset,
            staleTime:        LINK_TYPE_SEARCH_STALE_TIME,
        }),
        /** One link type. */
        linkType: (rid: Ontology.LinkType.Rid) => ({
            queryKey:  ['ontology', 'linkTypes', 'one', rid] as const,
            queryFn:   () => this.actions.linkType.get(rid),
            staleTime: TYPES_STALE_TIME,
        }),
        /** Every action type query: the key prefix to invalidate after a write. */
        actionTypes: {
            queryKey: ['ontology', 'actionTypes'] as const,
        },
        /** A page of action types. The last page stays until the next one is in. */
        actionTypePage: (request: Ontology.API.ActionType.List.Request) => ({
            queryKey:        ['ontology', 'actionTypes', 'page', request] as const,
            queryFn:         () => this.actions.actionType.listWithObjectTypes(request),
            staleTime:       TYPES_STALE_TIME,
            placeholderData: keepPreviousData,
        }),
    }

    public override cleanup(): void {}
}

export const OntologySDK = SDK.get<OntologySDKImpl>('Ontology')

export namespace OntologySDK {

    export type State = Record<string, never>

    export type Actions = OntologyActions

    export type Dialogs = _OntologySDKDialogs

    /** Link types, and the object types they join. */
    export interface LinkTypePage extends Ontology.API.LinkType.List.Response {
        objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Meta>
    }

    /** Action types, and the object types they write. */
    export interface ActionTypePage extends Ontology.API.ActionType.List.Response {
        objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Meta>
    }
}
