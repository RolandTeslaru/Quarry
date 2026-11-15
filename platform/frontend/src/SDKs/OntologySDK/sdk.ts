import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import type { Ontology } from '@quarry/shared/domain'
import { BaseSDK } from '../core/BaseSDK'
import { OntologyActions } from './actions'
import { _createOntologyDialogs_, type _OntologySDKDialogs } from './dialogs'

/** The ontology's types — object, link and action types — as Ontology Studio shows them (query cache only, for now). */
@SDK('Ontology')
export class OntologySDKImpl extends BaseSDK<OntologySDK.State> {

    public readonly useStore: BaseSDK.Store<OntologySDK.State> = createWithEqualityFn(
        immer<OntologySDK.State>(() => ({})),
        shallow,
    )

    public readonly actions: OntologySDK.Actions = new OntologyActions(this)

    public readonly dialogs: OntologySDK.Dialogs = _createOntologyDialogs_()

    public override readonly query = {
        /** Every object type query — pages of metas, metas by RID, single ones — the key prefix to invalidate after a write. */
        objectTypes: {
            queryKey: ['ontology', 'objectTypes'] as const,
        },
        /**
         * The object types the user can read as meta, by name, a page at a time: a picker's list, loaded as it
         * scrolls. Under objectTypes' key, so a create that invalidates those refreshes these.
         */
        objectTypeMetas: (search: string) => ({
            queryKey: ['ontology', 'objectTypes', 'meta', search] as const,
            queryFn: ({ pageParam }: { pageParam: number }) => this.actions.objectType.listMeta(search, pageParam),
            initialPageParam: 0,
            getNextPageParam: (page: Ontology.API.ObjectType.Meta.List.Response) => page.nextOffset,
            staleTime: 0,
        }),
        /** These object types as meta, by RID: the ones a list of link or action types names. */
        objectTypeMetasByRid: (rids: Ontology.ObjectType.Rid[]) => ({
            queryKey: ['ontology', 'objectTypes', 'meta', 'by-rid', rids] as const,
            queryFn: () => this.actions.objectType.getMetas(rids),
            staleTime: 0,
        }),
        /** One object type, whole: its properties included. */
        objectType: (rid: Ontology.ObjectType.Rid | null) => ({
            queryKey: ['ontology', 'objectTypes', 'one', rid] as const,
            queryFn: () => this.actions.objectType.get(rid!),
            staleTime: 0,
            enabled: rid !== null,
        }),
        /** Every link type the user can read, by name. */
        linkTypes: {
            queryKey: ['ontology', 'linkTypes'] as const,
            queryFn: () => this.actions.linkType.list(),
            staleTime: 0,
        },
        /** Every action type the user can read, by name. */
        actionTypes: {
            queryKey: ['ontology', 'actionTypes'] as const,
            queryFn: () => this.actions.actionType.list(),
            staleTime: 0,
        },
    }

    /** Nothing of its own: types live in the query cache, cleared with it. */
    public override cleanup(): void {}
}

export const OntologySDK = SDK.get<OntologySDKImpl>('Ontology')

export namespace OntologySDK {

    export type State = Record<string, never>

    export type Actions = OntologyActions

    export type Dialogs = _OntologySDKDialogs
}
