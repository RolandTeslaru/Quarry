import type { JSONContent } from '@tiptap/core'
import type { Dossier } from '@quarry/shared/domain'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { DossierActions } from './actions'
import { _createDossierDialogs_, type _DossierSDKDialogs } from './dialogs'

@SDK('Dossier')
export class DossierSDKImpl extends BaseSDK<DossierSDK.State> {

    public readonly useStore: BaseSDK.Store<DossierSDK.State> = createWithEqualityFn(
        immer<DossierSDK.State>(() => ({
            documents: {},
        })),
        shallow,
    )



    public readonly actions: DossierSDK.Actions = new DossierActions(this)



    public readonly dialogs: DossierSDK.Dialogs = _createDossierDialogs_()



    public override readonly query = {
        dossiers: {
            queryKey:  ['dossier', 'dossiers'] as const,
            queryFn:   () => this.actions.list(),
            staleTime: 0,
        },

        dossier: (rid: Dossier.Rid) => ({
            queryKey:  ['dossier', 'dossier', rid] as const,
            queryFn:   () => this.actions.get(rid),
            staleTime: 0,
        }),
    }



    public override cleanup(): void {
        this.actions.cleanup()
        this.setState({ documents: {} })
    }
}

export const DossierSDK = SDK.get<DossierSDKImpl>('Dossier')

export namespace DossierSDK {

    export type Actions = DossierActions
    export type Dialogs = _DossierSDKDialogs

    export interface Draft {
        content:  JSONContent
        // The save it was edited from.
        revision: number
        canWrite: boolean
        // Conflict: a newer one was saved somewhere else, and nothing is saved until the writer picks one.
        status:   'saved' | 'edited' | 'saving' | 'failed' | 'conflict'
    }

    export interface State {
        documents: Record<Dossier.Rid, Draft>
    }
}
