import { ObjectExplorer, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { ObjectExplorerSDKImpl } from '../sdk'

import API         = ObjectExplorer.API.Exploration
import Exploration = ObjectExplorer.Exploration

export class ExplorationActions extends ActionGroup<ObjectExplorerSDKImpl> {

    protected readonly log = log.withContext('ObjectExplorer.Actions.Exploration')



    public list(): Promise<API.List.Response> {
        return API.list(api)
    }



    public async get(rid: Exploration.Rid): Promise<API.Get.Response> {

        const data = await API.get(api, rid)

        this.sdk.setState(state => {
            state.explorations[rid] = data.exploration
        })

        return data
    }



    public async open(rid: Exploration.Rid, application: Platform.Application.Id): Promise<API.Open.Response> {

        const data = await API.open(api, rid, { application })

        this.sdk.setState(state => {
            state.explorations[rid] = data.exploration
        })

        this.sdk.seedQuery(query => query.exploration(rid), data)

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        return data
    }



    public async create(request: API.Create.Request): Promise<Exploration> {

        try {
            const { exploration } = await API.create(api, request)

            const library = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.children(request.parentRid)),
                this.sdk.invalidate(this.sdk.query.explorations),
            ])

            return exploration
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the object exploration", {
                description: errorMessage(error),
            })

            throw error
        }
    }
}
