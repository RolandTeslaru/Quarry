import { Mediaset } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { MediasetsSDKImpl } from '../sdk'

import API = Mediaset.API.Item



export class ItemActions extends ActionGroup<MediasetsSDKImpl> {

    protected readonly log = log.withContext('Mediasets.Actions.Item')



    /** By RID: one that's gone, or that the user can't read, is missing. */
    public async getMany(rids: Mediaset.Item.Rid[]): Promise<Record<Mediaset.Item.Rid, Mediaset.Item>> {

        const data = await API.getMany(api, { rids })

        const items: Record<Mediaset.Item.Rid, Mediaset.Item> = {}

        for (const item of data.items)
            items[item.rid] = item

        return items
    }



    public getPageCount(rid: Mediaset.Item.Rid): Promise<API.GetPageCount.Response> {
        return API.getPageCount(api, rid)
    }



    public getHistory(rid: Mediaset.Rid, logicalPath: string): Promise<API.History.Response> {
        return API.getHistory(api, rid, { logicalPath })
    }



    public getThumbnail(
        rid:  Mediaset.Item.Rid,
        size: Mediaset.Thumbnail.Size,
        page: Mediaset.Item.Page,
    ): Promise<Blob | null> {
        return API.getThumbnail(api, rid, size, page)
    }



    public getContent(rid: Mediaset.Item.Rid): Promise<Blob> {
        return API.getContent(api, rid)
    }



    public async download(item: Mediaset.Item): Promise<void> {

        try {
            const blob = await this.sdk.fetch(this.sdk.query.item.getContent(item.rid))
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
