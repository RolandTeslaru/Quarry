import { Catalog, Dataset, type Library, type Platform } from '@quarry/shared/domain'
import { api } from '@/SDKs/api'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import type { CatalogSDKImpl } from '../sdk'

/** `CatalogSDK.actions.dataset` */
export class DatasetActions extends ActionGroup<CatalogSDKImpl> {

    protected readonly log = log.withContext('Catalog.Actions.Dataset')

    /**
     * The dataset's page opening in an app — its route's loader, on enter. One
     * request: the dataset and its latest version, the open recorded (audit). Seeds
     * the page's queries, and the app's recents now start with it.
     */
    public async open(rid: Dataset.Rid, application: Platform.Application.Id): Promise<Catalog.API.Dataset.Open.Response> {
        const data = await Catalog.API.Dataset.open(api, rid, { application })

        this.sdk.setState(state => {
            state.datasets[rid] = data.dataset
        })

        this.sdk.seedQuery(query => query.dataset(rid), { dataset: data.dataset })
        this.sdk.seedQuery(query => query.version(rid), { version: data.version })

        void AuditSDK.invalidate(AuditSDK.query.recents(application))

        return data
    }

    public list(): Promise<Catalog.API.Dataset.List.Response> {
        return Catalog.API.Dataset.list(api)
    }

    public async get(rid: Dataset.Rid): Promise<Catalog.API.Dataset.Get.Response> {
        const data = await Catalog.API.Dataset.get(api, rid)

        this.sdk.setState(state => {
            state.datasets[rid] = data.dataset
        })

        return data
    }

    public version(rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Catalog.API.Dataset.GetVersion.Response> {
        return Catalog.API.Dataset.getVersion(api, rid, sequence)
    }

    public preview(rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Catalog.API.Dataset.Preview.Response> {
        return Catalog.API.Dataset.preview(api, rid, { sequence })
    }

    /** A page of the dataset's transactions, newest first, with the views holding from them. */
    public getHistory(rid: Dataset.Rid, offset: number): Promise<Catalog.API.Dataset.GetHistory.Response> {
        return Catalog.API.Dataset.getHistory(api, rid, { offset })
    }

    /** One raw file on its own: rows for Parquet and CSV, text for JSON. */
    public previewFile(rid: Dataset.Rid, path: string): Promise<Catalog.API.Dataset.PreviewFile.Response> {
        return Catalog.API.Dataset.previewFile(api, rid, { path })
    }

    public getLatestTransaction(rid: Dataset.Rid): Promise<Catalog.API.Dataset.GetLatestTransaction.Response> {
        return Catalog.API.Dataset.getLatestTransaction(api, rid)
    }

    public getColumnStats(rid: Dataset.Rid): Promise<Catalog.API.Dataset.GetColumnStats.Response> {
        return Catalog.API.Dataset.getColumnStats(api, rid)
    }

    /** A schema detected from the dataset's first file; nothing is saved. */
    public detectSchema(rid: Dataset.Rid): Promise<Catalog.API.Dataset.DetectSchema.Response> {
        return Catalog.API.Dataset.detectSchema(api, rid)
    }

    /** The first rows read with a draft schema; nothing is saved. */
    public previewWithSchema(rid: Dataset.Rid, schema: Catalog.TabularSchema): Promise<Catalog.API.Dataset.PreviewWithSchema.Response> {
        return Catalog.API.Dataset.previewWithSchema(api, rid, { schema, limit: 20 })
    }

    /** Saves the schema as a new version — same files, read this way from now on — and refreshes what reads it. */
    public async setSchema(rid: Dataset.Rid, schema: Catalog.TabularSchema): Promise<Catalog.API.Dataset.SetSchema.Response> {
        const data = await Catalog.API.Dataset.setSchema(api, rid, { schema })

        await Promise.all([
            this.sdk.invalidate(this.sdk.query.dataset(rid)),
            this.sdk.invalidate(this.sdk.query.versions(rid)),
            this.sdk.invalidate(this.sdk.query.history(rid)),
            this.sdk.invalidate(this.sdk.query.previews(rid)),
            this.sdk.invalidate(this.sdk.query.latestTransaction(rid)),
            this.sdk.invalidate(this.sdk.query.columnStats(rid)),
        ])

        return data
    }

    /** Takes the schema away: a new version, same files, read as raw files again. */
    public async removeSchema(rid: Dataset.Rid): Promise<Catalog.API.Dataset.RemoveSchema.Response> {
        const data = await Catalog.API.Dataset.removeSchema(api, rid)

        await Promise.all([
            this.sdk.invalidate(this.sdk.query.dataset(rid)),
            this.sdk.invalidate(this.sdk.query.versions(rid)),
            this.sdk.invalidate(this.sdk.query.history(rid)),
            this.sdk.invalidate(this.sdk.query.previews(rid)),
            this.sdk.invalidate(this.sdk.query.latestTransaction(rid)),
            this.sdk.invalidate(this.sdk.query.columnStats(rid)),
        ])

        return data
    }

    public async createFromFile(parentRid: Library.Resource.Rid, file: File): Promise<Catalog.API.Dataset.Upload.Response> {
        const data = await Catalog.API.Dataset.createFromFile(api, { parentRid }, file, file.name)

        this.sdk.setState(state => {
            state.datasets[data.dataset.rid] = data.dataset
        })

        await LibrarySDK.invalidate(LibrarySDK.query.children(parentRid))

        return data
    }

    public async upload(
        rid:  Dataset.Rid,
        mode: Catalog.API.Dataset.Upload.Fields['mode'],
        file: File,
    ): Promise<Catalog.API.Dataset.Upload.Response> {
        const data = await Catalog.API.Dataset.upload(api, rid, { mode }, file, file.name)

        this.sdk.setState(state => {
            state.datasets[rid] = data.dataset
        })

        await Promise.all([
            this.sdk.invalidate(this.sdk.query.dataset(rid)),
            this.sdk.invalidate(this.sdk.query.versions(rid)),
            this.sdk.invalidate(this.sdk.query.history(rid)),
            this.sdk.invalidate(this.sdk.query.previews(rid)),
        ])

        return data
    }
}
