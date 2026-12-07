import type { Catalog, Dataset } from '@quarry/shared/domain'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { CatalogActions } from './actions'
import { _createCatalogDialogs_, type _CatalogSDKDialogs } from './dialogs'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'

/** A committed version never changes; only the latest version moves. */
const PAST_VERSION_STALE_TIME = Infinity
const LATEST_VERSION_STALE_TIME = 0

@SDK('Catalog')
export class CatalogSDKImpl extends BaseSDK<CatalogSDK.State> {

    public readonly useStore: BaseSDK.Store<CatalogSDK.State> = createWithEqualityFn(
        immer<CatalogSDK.State>(() => ({
            datasets: {},
        })),
        shallow,
    )

    public readonly actions: CatalogSDK.Actions = new CatalogActions(this)

    public readonly dialogs: CatalogSDK.Dialogs = _createCatalogDialogs_()

    // Lists, versions and previews are read-only results for one screen: they live in the query cache only.
    public override readonly query = {
        /** Every dataset the user can see — the dataset app's home. */
        datasets: {
            queryKey: ['catalog', 'datasets'] as const,
            queryFn: () => this.actions.dataset.list(),
            staleTime: 0,
        },

        dataset: (rid: Dataset.Rid) => ({
            queryKey: ['catalog', 'dataset', rid] as const,
            queryFn: () => this.actions.dataset.get(rid),
            staleTime: 0,
        }),

        version: (rid: Dataset.Rid, sequence?: Dataset.Sequence) => ({
            queryKey: ['catalog', 'version', rid, sequence ?? 'latest'] as const,
            queryFn: () => this.actions.dataset.version(rid, sequence),
            staleTime: sequence === undefined ? LATEST_VERSION_STALE_TIME : PAST_VERSION_STALE_TIME,
        }),

        /** Every version of a dataset — the key prefix to invalidate after a write. */
        versions: (rid: Dataset.Rid) => ({
            queryKey: ['catalog', 'version', rid] as const,
        }),

        /** Every preview of a dataset, its raw files' included — the key prefix to invalidate after a write. */
        previews: (rid: Dataset.Rid) => ({
            queryKey: ['catalog', 'preview', rid] as const,
        }),

        preview: (rid: Dataset.Rid, sequence?: Dataset.Sequence) => ({
            queryKey: ['catalog', 'preview', rid, sequence ?? 'latest'] as const,
            queryFn: () => this.actions.dataset.preview(rid, sequence),
            staleTime: sequence === undefined ? LATEST_VERSION_STALE_TIME : PAST_VERSION_STALE_TIME,
        }),

        /** The dataset's transactions, newest first, a page at a time as the history scrolls. */
        history: (rid: Dataset.Rid) => ({
            queryKey:         ['catalog', 'history', rid] as const,
            queryFn:          ({ pageParam }: { pageParam: number }) => this.actions.dataset.getHistory(rid, pageParam),
            initialPageParam: 0,
            getNextPageParam: (page: Catalog.API.Dataset.GetHistory.Response) => page.nextOffset,
            staleTime:        0,
        }),

        /** One raw file, under the preview's key: whatever refreshes the preview refreshes it. */
        filePreview: (rid: Dataset.Rid, path: string) => ({
            queryKey: ['catalog', 'preview', rid, 'file', path] as const,
            queryFn: () => this.actions.dataset.previewFile(rid, path),
            staleTime: 0,
        }),

        /** When, by whom and how the latest version was written. */
        latestTransaction: (rid: Dataset.Rid) => ({
            queryKey: ['catalog', 'transaction', 'latest', rid] as const,
            queryFn: () => this.actions.dataset.getLatestTransaction(rid),
            staleTime: 0,
        }),

        /** A schema for a raw dataset's files, detected from the first of them — where Apply schema starts. */
        detectedSchema: (rid: Dataset.Rid) => ({
            queryKey: ['catalog', 'detected-schema', rid] as const,
            queryFn: () => this.actions.dataset.detectSchema(rid),
            staleTime: 0,
        }),

        /** Each column's nulls and distinct values — a read of every file, so a page asks for it (`enabled`) on demand. */
        columnStats: (rid: Dataset.Rid) => ({
            queryKey: ['catalog', 'column-stats', rid] as const,
            queryFn: () => this.actions.dataset.getColumnStats(rid),
            staleTime: Infinity,
        }),
    }

    public override cleanup(): void {
        this.setState({
            datasets: {},
        })
    }
}

export const CatalogSDK = SDK.get<CatalogSDKImpl>('Catalog')

export namespace CatalogSDK {

    export type State = {
        datasets: Record<Dataset.Rid, Dataset>
    }

    export type Actions = CatalogActions
    export type Dialogs = _CatalogSDKDialogs
}
