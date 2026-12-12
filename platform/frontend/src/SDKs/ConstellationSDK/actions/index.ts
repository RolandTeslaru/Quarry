import { Constellation, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { ConstellationSDKImpl } from '../sdk'

import API = Constellation.API

export class ConstellationActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions')



    public list(): Promise<API.List.Response> {
        return API.list(api)
    }



    public async get(rid: Constellation.Rid): Promise<API.Get.Response> {

        const data = await API.get(api, rid)

        this.sdk.setState(state => {
            state.constellations[rid] = data.constellation
        })

        return data
    }



    public async open(rid: Constellation.Rid, application: Platform.Application.Id): Promise<API.Open.Response> {

        const data = await API.open(api, rid, { application })

        this.sdk.setState(state => {
            state.constellations[rid] = data.constellation
        })

        this.sdk.seedQuery(query => query.constellation(rid), data)

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        return data
    }



    public async create(request: API.Create.Request): Promise<Constellation> {

        try {
            const { constellation } = await API.create(api, request)

            const library = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.children(request.parentRid)),
                this.sdk.invalidate(this.sdk.query.constellations),
            ])

            return constellation
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the constellation", {
                description: errorMessage(error),
            })

            throw error
        }
    }
}
