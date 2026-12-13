import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { MediasetsSDKImpl } from '../sdk'
import { ItemActions } from './item'
import { MediasetActions } from './mediaset'



export class MediasetsActions extends ActionGroup<MediasetsSDKImpl> {

    protected readonly log = log.withContext('Mediasets.Actions')



    public readonly mediaset = new MediasetActions(this.sdk)
    public readonly item     = new ItemActions(this.sdk)
}
