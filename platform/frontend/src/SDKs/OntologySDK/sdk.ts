import type { InfiniteData } from '@tanstack/react-query'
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

// Reopening a scrolled list would otherwise fetch each of its pages again.
const LINK_TYPE_SEARCH_STALE_TIME = 5 * 60_000

type MetaPages = InfiniteData<Ontology.API.ObjectType.Meta.List.Response>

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
            queryFn:          ({ pageParam }: { pageParam: number }) => this.actions.objectType.listMeta(search, pageParam),
            initialPageParam: 0,
            refetchInterval:  ({ state }: { state: { data?: MetaPages } }) => {
                const pending = state.data?.pages.some(page =>
                    page.objectTypes.some(type => type.initialization === 'pending'),
                )

                return pending ? INITIALIZATION_POLL_MS : false
            },
            getNextPageParam: (page: Ontology.API.ObjectType.Meta.List.Response) => page.nextOffset,
            staleTime:        TYPES_STALE_TIME,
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
        /** Every link type the user can read, by name. */
        linkTypes: {
            queryKey:  ['ontology', 'linkTypes'] as const,
            queryFn:   () => this.actions.linkType.list(),
            staleTime: TYPES_STALE_TIME,
        },
        // A picker's list, a page at a time as it scrolls; under linkTypes' key, so a create refreshes it.
        linkTypeSearch: (search: string, objectTypeRids: Ontology.ObjectType.Rid[]) => ({
            queryKey:         ['ontology', 'linkTypes', 'search', search, objectTypeRids] as const,
            queryFn:          ({ pageParam }: { pageParam: number }) => {
                return this.actions.linkType.search(search, objectTypeRids, pageParam)
            },
            initialPageParam: 0,
            getNextPageParam: (page: Ontology.API.LinkType.Search.Response) => page.nextOffset,
            staleTime:        LINK_TYPE_SEARCH_STALE_TIME,
        }),
        /** One link type. */
        linkType: (rid: Ontology.LinkType.Rid) => ({
            queryKey:  ['ontology', 'linkTypes', 'one', rid] as const,
            queryFn:   () => this.actions.linkType.get(rid),
            staleTime: TYPES_STALE_TIME,
        }),
        /** Every action type the user can read, by name. */
        actionTypes: {
            queryKey:  ['ontology', 'actionTypes'] as const,
            queryFn:   () => this.actions.actionType.list(),
            staleTime: TYPES_STALE_TIME,
        },
    }

    public override cleanup(): void {}
}

export const OntologySDK = SDK.get<OntologySDKImpl>('Ontology')

export namespace OntologySDK {

    export type State = Record<string, never>

    export type Actions = OntologyActions

    export type Dialogs = _OntologySDKDialogs
}
