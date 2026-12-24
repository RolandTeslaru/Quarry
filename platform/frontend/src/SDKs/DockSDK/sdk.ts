import { createWithEqualityFn } from 'zustand/traditional'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import type { App } from '@/AppKit'
import { BaseSDK } from '../core/BaseSDK'
import { DockActions } from './actions'

/** What the viewer keeps in the Dock, saved in their browser. */
@SDK('Dock')
export class DockSDKImpl extends BaseSDK<DockSDK.State> {

    public readonly useStore: BaseSDK.Store<DockSDK.State> = createWithEqualityFn<DockSDK.State>()(
        persist(
            immer(() => ({
                pinnedApps: [],
            })),
            { name: 'quarry.dock' },
        ),
        shallow,
    )

    public readonly actions: DockSDK.Actions = new DockActions(this)

    // Pins belong to the browser, not the session: resetting them here would clear the saved ones on sign-out.
    public override cleanup(): void {}
}

export const DockSDK = SDK.get<DockSDKImpl>('Dock')

export namespace DockSDK {

    export type State = {
        /** By home route, as two apps can share an id; in the order they were pinned. */
        pinnedApps: App.Definition['to'][]
    }

    export type Actions = DockActions
}
