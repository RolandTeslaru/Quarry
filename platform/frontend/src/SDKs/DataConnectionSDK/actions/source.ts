import { DataConnection, type Platform } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import type { DataConnectionSDKImpl } from '../sdk'

/** `DataConnectionSDK.actions.source` */
export class SourceActions extends ActionGroup<DataConnectionSDKImpl> {

    protected readonly log = log.withContext('DataConnection.Actions.Source')

    /**
     * The source's page opening in an app — its route's loader, on enter. One
     * request: the source, the open recorded (audit). Then it's the open source:
     * its runs go live until close.
     */
    public async open(rid: DataConnection.Source.Rid, application: Platform.Application.Id): Promise<DataConnection.API.Source.Open.Response> {
        const data = await DataConnection.API.Source.open(api, rid, { application })

        this.sdk.setState(state => {
            state.sources[rid] = data.source
            state.openSourceRid = rid
        })

        this.sdk.seedQuery(query => query.source.get(rid), { source: data.source })

        void AuditSDK.invalidate(AuditSDK.query.recents(application))

        return data
    }

    /** This source's page closed (the route's onLeave) — only if it's still the open one. */
    public close(rid: DataConnection.Source.Rid): void {
        // Switching sources can enter the new one before leaving the old: never close the newer.
        if (this.sdk.state.openSourceRid !== rid)
            return

        this.sdk.setState(state => {
            state.openSourceRid = null
        })
    }

    public async listDefinitions(): Promise<DataConnection.API.Source.ListDefinitions.Response> {
        const data = await DataConnection.API.Source.listDefinitions(api)

        this.sdk.setState({ definitions: data.definitions })

        return data
    }

    public list(request: DataConnection.API.Source.List.Request): Promise<DataConnection.API.Source.List.Response> {
        return DataConnection.API.Source.list(api, request)
    }

    public async get(rid: DataConnection.Source.Rid): Promise<DataConnection.API.Source.Get.Response> {
        const data = await DataConnection.API.Source.get(api, rid)

        this.sdk.setState(state => {
            state.sources[rid] = data.source
        })

        return data
    }

    public async create(request: DataConnection.API.Source.Create.Request): Promise<DataConnection.Source> {
        try {
            const { source } = await DataConnection.API.Source.create(api, request)

            await LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.parentRid))

            return source
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create source", { description: errorMessage(error) })

            throw error
        }
    }

    public async test(rid: DataConnection.Source.Rid): Promise<DataConnection.API.Source.Test.Response> {
        try {
            return await DataConnection.API.Source.test(api, rid)
        }
        catch (error) {
            this.log.error('test failed', describeError(error))
            NotificationSDK.toast.error("Couldn't test the connection", { description: errorMessage(error) })

            throw error
        }
    }

    public async explore(rid: DataConnection.Source.Rid): Promise<DataConnection.API.Source.Explore.Response> {
        try {
            const data = await DataConnection.API.Source.explore(api, rid)

            this.sdk.setState(state => {
                state.tables[rid] = data.tables
            })

            return data
        }
        catch (error) {
            this.log.error('explore failed', describeError(error))
            // A query: it reruns (window focus) — one toast per source, replaced, not stacked.
            NotificationSDK.toast.error("Couldn't load the source's tables", { id: `explore-${rid}`, description: errorMessage(error) })

            throw error
        }
    }

    /** One level of a folder of a source holding files (S3), read live from the source. */
    public async browse(rid: DataConnection.Source.Rid, prefix: string): Promise<DataConnection.API.Source.Browse.Response> {
        try {
            return await DataConnection.API.Source.browse(api, rid, { prefix })
        }
        catch (error) {
            this.log.error('browse failed', describeError(error))
            // A query: one toast per source, replaced, not stacked.
            NotificationSDK.toast.error("Couldn't list the source's files", { id: `browse-${rid}`, description: errorMessage(error) })

            throw error
        }
    }

    /** A source table's first rows, read live from the source — nothing is copied. */
    public async previewTable(rid: DataConnection.Source.Rid, table: DataConnection.Source.Table): Promise<DataConnection.API.Source.PreviewTable.Response> {
        try {
            return await DataConnection.API.Source.previewTable(api, rid, table)
        }
        catch (error) {
            this.log.error('preview failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't preview ${table.schema}.${table.name}`, { id: `preview-${rid}`, description: errorMessage(error) })

            throw error
        }
    }
}
