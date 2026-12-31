import { DataConnection } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { DataConnectionSDKImpl } from '../sdk'

/** `DataConnectionSDK.actions.sync` */
export class SyncActions extends ActionGroup<DataConnectionSDKImpl> {

    protected readonly log = log.withContext('DataConnection.Actions.Sync')

    public async list(sourceRid: DataConnection.Source.Rid): Promise<DataConnection.API.Sync.List.Response> {
        const data = await DataConnection.API.Sync.list(api, sourceRid)

        this.sdk.setState(state => {
            state.syncs[sourceRid] = Object.fromEntries(data.syncs.map(sync => [sync.rid, sync]))
        })

        return data
    }

    public async create(sourceRid: DataConnection.Source.Rid, request: DataConnection.API.Sync.Create.Request): Promise<DataConnection.Sync> {
        try {
            const { sync } = await DataConnection.API.Sync.create(api, sourceRid, request)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.sync.list(sourceRid)),
                LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.output.parentRid)),
            ]) 

            return sync
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the sync", { description: errorMessage(error) })

            throw error
        }
    }

    public async delete(sync: DataConnection.Sync): Promise<void> {
        try {
            await DataConnection.API.Sync.remove(api, sync.sourceRid, sync.rid)
            await this.sdk.invalidate(this.sdk.query.sync.list(sync.sourceRid))
        }
        catch (error) {
            this.log.error('delete failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't delete ${sync.name}`, { description: errorMessage(error) })

            throw error
        }
    }
}
