import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { MediasetViewerSDK, MediasetViewerSDKImpl } from '../sdk'



export class MediasetViewerActions extends ActionGroup<MediasetViewerSDKImpl> {

    protected readonly log = log.withContext('MediasetViewer.Actions')



    public setLayout(layout: MediasetViewerSDK.State['layout']): void {
        this.sdk.setState({ layout })
    }



    public toggleAbout(): void {
        this.sdk.setState(state => {
            state.aboutOpen = !state.aboutOpen
        })
    }
}
