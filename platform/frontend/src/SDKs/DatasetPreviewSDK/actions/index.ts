import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { DatasetPreviewSDKImpl } from '../sdk'

/** `DatasetPreviewSDK.actions`: opening and closing the app's panels. */
export class DatasetPreviewActions extends ActionGroup<DatasetPreviewSDKImpl> {

    protected readonly log = log.withContext('DatasetPreview.Actions')

    public openHistory(): void {
        this.sdk.setState(state => {
            state.historyOpen = true
        })
    }

    public closeHistory(): void {
        this.sdk.setState(state => {
            state.historyOpen = false
        })
    }
}
