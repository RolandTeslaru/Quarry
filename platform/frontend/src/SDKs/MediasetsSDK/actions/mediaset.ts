import { Mediaset, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { MediasetsSDKImpl } from '../sdk'

import API = Mediaset.API



export class MediasetActions extends ActionGroup<MediasetsSDKImpl> {

    protected readonly log = log.withContext('Mediasets.Actions.Mediaset')



    public list(request: API.List.Request): Promise<API.List.Response> {
        return API.list(api, request)
    }



    public async get(rid: Mediaset.Rid): Promise<API.Get.Response> {

        const data = await API.get(api, rid)

        this.sdk.setState(state => {
            state.mediasets[rid] = data.mediaset
        })

        return data
    }



    public getVersion(rid: Mediaset.Rid, sequence?: API.GetVersion.Sequence): Promise<API.GetVersion.Response> {
        return API.getVersion(api, rid, sequence)
    }



    public async open(rid: Mediaset.Rid, application: Platform.Application.Id): Promise<API.Open.Response> {

        const data = await API.open(api, rid, { application })

        this.sdk.setState(state => {
            state.mediasets[rid] = data.mediaset
        })

        this.sdk.seedQuery(query => query.mediaset.get(rid), { mediaset: data.mediaset })
        this.sdk.seedQuery(query => query.mediaset.getVersion(rid), { version: data.version })

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        return data
    }



    public async create(request: API.Create.Request): Promise<Mediaset> {

        try {
            const { mediaset } = await API.create(api, request)
            const library      = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.resource.listChildren(request.parentRid)),
                this.sdk.invalidate(this.sdk.query.mediasets),
            ])

            return mediaset
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the mediaset", { description: errorMessage(error) })
            throw error
        }
    }



    public async upload(rid: Mediaset.Rid, files: File[], mode: API.Upload.Fields['mode']): Promise<void> {

        try {
            await API.upload(api, rid, files, mode)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.mediaset.get(rid)),
                this.sdk.invalidate(this.sdk.query.mediasets),
            ])
        }
        catch (error) {
            this.log.error('upload failed', describeError(error))
            NotificationSDK.toast.error("Couldn't upload the files", { description: errorMessage(error) })
            throw error
        }
    }
}
