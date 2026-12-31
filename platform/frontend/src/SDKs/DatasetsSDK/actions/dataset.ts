import type { z } from 'zod'
import { Dataset, type Library, type Platform } from '@quarry/shared/domain'
import { api } from '@/SDKs/api'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import type { DatasetsSDKImpl } from '../sdk'

/** `DatasetsSDK.actions.dataset` */
export class DatasetActions extends ActionGroup<DatasetsSDKImpl> {

    protected readonly log = log.withContext('Datasets.Actions.Dataset')

    /**
     * The dataset's page opening in an app — its route's loader, on enter. One
     * request: the dataset and its latest version, the open recorded (audit). Seeds
     * the page's queries, and the app's recents now start with it.
     */
    public async open(rid: Dataset.Rid, application: Platform.Application.Id): Promise<Dataset.API.Open.Response> {
        const data = await Dataset.API.open(api, rid, { application })

        this.sdk.setState(state => {
            state.datasets[rid] = data.dataset
        })

        this.sdk.seedQuery(query => query.dataset.get(rid), { dataset: data.dataset })
        this.sdk.seedQuery(query => query.dataset.getVersion(rid), { version: data.version })

        void AuditSDK.invalidate(AuditSDK.query.recents(application))

        return data
    }

    public list(request: Dataset.API.List.Request): Promise<Dataset.API.List.Response> {
        return Dataset.API.list(api, request)
    }

    public async get(rid: Dataset.Rid): Promise<Dataset.API.Get.Response> {
        const data = await Dataset.API.get(api, rid)

        this.sdk.setState(state => {
            state.datasets[rid] = data.dataset
        })

        return data
    }

    public getVersion(rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Dataset.API.GetVersion.Response> {
        return Dataset.API.getVersion(api, rid, sequence)
    }

    public preview(rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Dataset.API.Preview.Response> {
        return Dataset.API.preview(api, rid, { sequence })
    }

    /** A page of the dataset's transactions, newest first, with the views holding from them. */
    public getHistory(rid: Dataset.Rid, query: z.input<typeof Dataset.API.GetHistory.Query>): Promise<Dataset.API.GetHistory.Response> {
        return Dataset.API.getHistory(api, rid, query)
    }

    /** One raw file on its own: rows for Parquet and CSV, text for JSON. */
    public previewFile(rid: Dataset.Rid, path: string): Promise<Dataset.API.PreviewFile.Response> {
        return Dataset.API.previewFile(api, rid, { path })
    }

    public getLatestTransaction(rid: Dataset.Rid): Promise<Dataset.API.GetLatestTransaction.Response> {
        return Dataset.API.getLatestTransaction(api, rid)
    }

    public getColumnStats(rid: Dataset.Rid): Promise<Dataset.API.GetColumnStats.Response> {
        return Dataset.API.getColumnStats(api, rid)
    }

    /** A schema detected from the dataset's first file; nothing is saved. */
    public detectSchema(rid: Dataset.Rid): Promise<Dataset.API.DetectSchema.Response> {
        return Dataset.API.detectSchema(api, rid)
    }

    /** The first rows read with a draft schema; nothing is saved. */
    public previewWithSchema(rid: Dataset.Rid, schema: Dataset.TabularSchema): Promise<Dataset.API.PreviewWithSchema.Response> {
        return Dataset.API.previewWithSchema(api, rid, { schema, limit: 20 })
    }

    /** Saves the schema as a new version — same files, read this way from now on — and refreshes what reads it. */
    public async setSchema(rid: Dataset.Rid, schema: Dataset.TabularSchema): Promise<Dataset.API.SetSchema.Response> {
        const data = await Dataset.API.setSchema(api, rid, { schema })

        await Promise.all([
            this.sdk.invalidate(this.sdk.query.dataset.get(rid)),
            this.sdk.invalidate(this.sdk.query.versions(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getHistory(rid)),
            this.sdk.invalidate(this.sdk.query.previews(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getLatestTransaction(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getColumnStats(rid)),
        ])

        return data
    }

    /** Takes the schema away: a new version, same files, read as raw files again. */
    public async removeSchema(rid: Dataset.Rid): Promise<Dataset.API.RemoveSchema.Response> {
        const data = await Dataset.API.removeSchema(api, rid)

        await Promise.all([
            this.sdk.invalidate(this.sdk.query.dataset.get(rid)),
            this.sdk.invalidate(this.sdk.query.versions(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getHistory(rid)),
            this.sdk.invalidate(this.sdk.query.previews(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getLatestTransaction(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getColumnStats(rid)),
        ])

        return data
    }

    public async createFromFile(parentRid: Library.Resource.Rid, file: File): Promise<Dataset.API.Upload.Response> {
        const data = await Dataset.API.createFromFile(api, { parentRid }, file, file.name)

        this.sdk.setState(state => {
            state.datasets[data.dataset.rid] = data.dataset
        })

        await LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(parentRid))

        return data
    }

    public async upload(
        rid:  Dataset.Rid,
        mode: Dataset.API.Upload.Fields['mode'],
        file: File,
    ): Promise<Dataset.API.Upload.Response> {
        const data = await Dataset.API.upload(api, rid, { mode }, file, file.name)

        this.sdk.setState(state => {
            state.datasets[rid] = data.dataset
        })

        await Promise.all([
            this.sdk.invalidate(this.sdk.query.dataset.get(rid)),
            this.sdk.invalidate(this.sdk.query.versions(rid)),
            this.sdk.invalidate(this.sdk.query.dataset.getHistory(rid)),
            this.sdk.invalidate(this.sdk.query.previews(rid)),
        ])

        return data
    }
}
