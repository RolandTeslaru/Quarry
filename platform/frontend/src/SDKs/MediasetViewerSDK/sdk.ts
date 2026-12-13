import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { MediasetViewerActions } from './actions'
import * as selectors from './selectors'

const initialState: MediasetViewerSDK.State = {
    layout:    'grid',
    aboutOpen: true,
}



@SDK('MediasetViewer')
export class MediasetViewerSDKImpl extends BaseSDK<MediasetViewerSDK.State> {

    public readonly useStore: BaseSDK.Store<MediasetViewerSDK.State> = createWithEqualityFn(
        immer<MediasetViewerSDK.State>(() => initialState),
        shallow,
    )



    public readonly selectors: MediasetViewerSDK.Selectors = selectors



    public readonly actions: MediasetViewerSDK.Actions = new MediasetViewerActions(this)



    public override cleanup(): void {
        this.setState(initialState)
    }
}



export const MediasetViewerSDK = SDK.get<MediasetViewerSDKImpl>('MediasetViewer')

export namespace MediasetViewerSDK {

    export type State = {
        layout:    'grid' | 'list'
        aboutOpen: boolean
    }

    export type Actions   = MediasetViewerActions
    export type Selectors = typeof selectors
}
