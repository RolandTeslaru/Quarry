import type { ObjectExplorer } from '@quarry/shared/domain'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { ObjectExplorerActions } from './actions'
import { _createObjectExplorerDialogs_, type _ObjectExplorerSDKDialogs } from './dialogs'

@SDK('ObjectExplorer')
export class ObjectExplorerSDKImpl extends BaseSDK<ObjectExplorerSDK.State> {

    public readonly useStore: BaseSDK.Store<ObjectExplorerSDK.State> = createWithEqualityFn(
        immer<ObjectExplorerSDK.State>(() => ({
            exploration: null,
        })),
        shallow,
    )



    public readonly actions: ObjectExplorerSDK.Actions = new ObjectExplorerActions(this)



    public readonly dialogs: ObjectExplorerSDK.Dialogs = _createObjectExplorerDialogs_()



    public override readonly query = {
        explorations: {
            queryKey:  ['object-explorer', 'explorations'] as const,
            queryFn:   () => this.actions.exploration.list(),
            staleTime: 0,
        },
    }



    public override cleanup(): void {
        this.setState({ exploration: null })
    }
}

export const ObjectExplorerSDK = SDK.get<ObjectExplorerSDKImpl>('ObjectExplorer')

export namespace ObjectExplorerSDK {

    export type State = {
        exploration: ObjectExplorer.Exploration | null
    }

    export type Actions = ObjectExplorerActions
    export type Dialogs = _ObjectExplorerSDKDialogs
}
