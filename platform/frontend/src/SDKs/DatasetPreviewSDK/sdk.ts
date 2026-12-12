import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { BaseSDK } from '../core/BaseSDK'
import { DatasetPreviewActions } from './actions'

/** The dataset preview app's own state: how its screen is laid out. The dataset itself is DatasetsSDK's. */
@SDK('DatasetPreview')
export class DatasetPreviewSDKImpl extends BaseSDK<DatasetPreviewSDK.State> {

    public readonly useStore: BaseSDK.Store<DatasetPreviewSDK.State> = createWithEqualityFn(
        immer<DatasetPreviewSDK.State>(() => ({
            historyOpen: false,
        })),
        shallow,
    )

    public readonly actions: DatasetPreviewSDK.Actions = new DatasetPreviewActions(this)

    public override cleanup(): void {
        this.setState({
            historyOpen: false,
        })
    }
}

export const DatasetPreviewSDK = SDK.get<DatasetPreviewSDKImpl>('DatasetPreview')

export namespace DatasetPreviewSDK {

    export type State = {
        /** The right sidebar with the dataset's versions, to pick one to preview. */
        historyOpen: boolean
    }

    export type Actions = DatasetPreviewActions
}
