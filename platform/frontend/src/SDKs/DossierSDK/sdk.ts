import type { Editor, JSONContent } from '@tiptap/core'
import type { Dossier } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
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
            dossier: null,
        })),
        shallow,
    )



    // Mutable, not reactive: the open dossier's editor, replaced together with it.
    public readonly runtime = {
        editor: null as Editor | null,
    }



    public readonly actions: DossierSDK.Actions = new DossierActions(this)



    public readonly dialogs: DossierSDK.Dialogs = _createDossierDialogs_()



    public override readonly query = {
        /** Every list of dossiers: the key prefix to invalidate after a write. */
        dossiers: {
            queryKey: ['dossier', 'dossiers'] as const,
        },

        /** A page of the dossiers the user can see. The last page stays until the next one is in. */
        dossierPage: (request: Dossier.API.List.Request) => ({
            queryKey:        ['dossier', 'dossiers', 'page', request] as const,
            queryFn:         () => this.actions.list(request),
            staleTime:       0,
            placeholderData: keepPreviousData,
        }),

        dossier: (rid: Dossier.Rid) => ({
            queryKey:  ['dossier', 'dossier', rid] as const,
            queryFn:   () => this.actions.get(rid),
            staleTime: 0,
        }),
    }



    public override cleanup(): void {

        this.actions.cleanup()

        this.runtime.editor?.destroy()
        this.runtime.editor = null

        this.setState({ dossier: null })
    }
}

export const DossierSDK = SDK.get<DossierSDKImpl>('Dossier')

export namespace DossierSDK {

    export type Actions = DossierActions
    export type Dialogs = _DossierSDKDialogs

    export interface OpenDossier {
        rid:      Dossier.Rid
        content:  JSONContent
        // The save it was edited from.
        revision: number
        canWrite: boolean
        // Conflict: a newer one was saved somewhere else, and nothing is saved until the writer picks one.
        status:   'saved' | 'edited' | 'saving' | 'failed' | 'conflict'
        view:     View
    }

    // How the page shows it. Starts over each time the dossier is opened.
    export interface View {
        reading:   boolean
        outline:   boolean
        ribbon:    boolean
        exporting: boolean
    }

    export interface State {
        // Null until the first one opens. The page and its actions run only with one open, so they read `dossier!`.
        dossier: OpenDossier | null
    }
}
