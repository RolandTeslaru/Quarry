import { Mediaset } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { MediasetsSDKImpl } from '../sdk'

import API = Mediaset.API.Item



export class ItemActions extends ActionGroup<MediasetsSDKImpl> {

    protected readonly log = log.withContext('Mediasets.Actions.Item')



    public getHistory(rid: Mediaset.Rid, logicalPath: string): Promise<API.History.Response> {
        return API.getHistory(api, rid, { logicalPath })
    }



    public getThumbnail(rid: Mediaset.Item.Rid, size: Mediaset.Thumbnail.Size): Promise<Blob | null> {
        return API.getThumbnail(api, rid, size)
    }



    public getContent(rid: Mediaset.Item.Rid): Promise<Blob> {
        return API.download(api, rid)
    }



    public async download(item: Mediaset.Item): Promise<void> {

        try {
            const blob = await this.sdk.fetch(this.sdk.query.original(item.rid))
            const link = document.createElement('a')

            link.href     = URL.createObjectURL(blob)
            link.download = item.logicalPath
            link.click()

            setTimeout(() => URL.revokeObjectURL(link.href), 0)
        }
        catch (error) {
            this.log.error('download failed', describeError(error))
            NotificationSDK.toast.error("Couldn't download the file", { description: errorMessage(error) })
            throw error
        }
    }
}
