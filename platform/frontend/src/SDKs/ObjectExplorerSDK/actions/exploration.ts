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



    public list(request: API.List.Request): Promise<API.List.Response> {
        return API.list(api, request)
    }



    public async open(
        rid:         Exploration.Rid,
        application: Platform.Application.Id,
        abortSignal: AbortSignal,
    ): Promise<API.Open.Response> {

        const data = await API.open(api, rid, { application })

        // Aborted when the user went elsewhere meanwhile: another exploration may be the open one.
        if (!abortSignal.aborted)
            this.sdk.setState({ exploration: data.exploration })

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        return data
    }



    public async create(request: API.Create.Request): Promise<Exploration> {

        try {
            const { exploration } = await API.create(api, request)

            const library = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.resource.listChildren(request.parentRid)),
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
