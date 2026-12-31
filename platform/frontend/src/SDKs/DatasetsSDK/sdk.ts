import type { Dataset } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import type { z } from 'zod'
import { BaseSDK } from '../core/BaseSDK'
import { DatasetsActions } from './actions'
import { _createDatasetsDialogs_, type _DatasetsSDKDialogs } from './dialogs'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'

/** A committed version never changes; only the latest version moves. */
const PAST_VERSION_STALE_TIME = Infinity
const LATEST_VERSION_STALE_TIME = 0

@SDK('Datasets')
export class DatasetsSDKImpl extends BaseSDK<DatasetsSDK.State> {

    public readonly useStore: BaseSDK.Store<DatasetsSDK.State> = createWithEqualityFn(
        immer<DatasetsSDK.State>(() => ({
            datasets: {},
        })),
        shallow,
    )

    public readonly actions: DatasetsSDK.Actions = new DatasetsActions(this)

    public readonly dialogs: DatasetsSDK.Dialogs = _createDatasetsDialogs_()

    // Lists, versions and previews are read-only results for one screen: they live in the query cache only.
    public override readonly query = {
        /** Every list of datasets: the key prefix to invalidate. */
        datasets: {
            queryKey: ['datasets', 'list'] as const,
        },

        dataset: {
            /** A page of the datasets the user can see. The last page stays until the next one is in. */
            list: (request: Dataset.API.List.Request) => ({
                queryKey: ['datasets', 'list', 'page', request] as const,
                queryFn: () => this.actions.dataset.list(request),
                staleTime: 0,
                placeholderData: keepPreviousData,
            }),

            get: (rid: Dataset.Rid) => ({
                queryKey: ['datasets', 'dataset', rid] as const,
                queryFn: () => this.actions.dataset.get(rid),
                staleTime: 0,
            }),

            getVersion: (rid: Dataset.Rid, sequence?: Dataset.Sequence) => ({
                queryKey: ['datasets', 'version', rid, sequence ?? 'latest'] as const,
                queryFn: () => this.actions.dataset.getVersion(rid, sequence),
                staleTime: sequence === undefined ? LATEST_VERSION_STALE_TIME : PAST_VERSION_STALE_TIME,
            }),

            preview: (rid: Dataset.Rid, sequence?: Dataset.Sequence) => ({
                queryKey: ['datasets', 'preview', rid, sequence ?? 'latest'] as const,
                queryFn: () => this.actions.dataset.preview(rid, sequence),
                staleTime: sequence === undefined ? LATEST_VERSION_STALE_TIME : PAST_VERSION_STALE_TIME,
            }),

            /** The dataset's transactions, newest first, a page at a time as the history scrolls. */
            getHistory: (rid: Dataset.Rid, query: z.input<typeof Dataset.API.GetHistory.Query> = {}) => ({
                queryKey:  ['datasets', 'history', rid, query] as const,
                queryFn:   () => this.actions.dataset.getHistory(rid, query),
                staleTime: 0,
            }),

            /** One raw file, under the preview's key: whatever refreshes the preview refreshes it. */
            previewFile: (rid: Dataset.Rid, path: string) => ({
                queryKey: ['datasets', 'preview', rid, 'file', path] as const,
                queryFn: () => this.actions.dataset.previewFile(rid, path),
                staleTime: 0,
            }),

            /** When, by whom and how the latest version was written. */
            getLatestTransaction: (rid: Dataset.Rid) => ({
                queryKey: ['datasets', 'transaction', 'latest', rid] as const,
                queryFn: () => this.actions.dataset.getLatestTransaction(rid),
                staleTime: 0,
            }),

            /** A schema for a raw dataset's files, detected from the first of them — where Apply schema starts. */
            detectSchema: (rid: Dataset.Rid) => ({
                queryKey: ['datasets', 'detected-schema', rid] as const,
                queryFn: () => this.actions.dataset.detectSchema(rid),
                staleTime: 0,
            }),

            /** Each column's nulls and distinct values — a read of every file, so a page asks for it (`enabled`) on demand. */
            getColumnStats: (rid: Dataset.Rid) => ({
                queryKey: ['datasets', 'column-stats', rid] as const,
                queryFn: () => this.actions.dataset.getColumnStats(rid),
                staleTime: Infinity,
            }),
        },

        /** Every version of a dataset — the key prefix to invalidate after a write. */
        versions: (rid: Dataset.Rid) => ({
            queryKey: ['datasets', 'version', rid] as const,
        }),

        /** Every preview of a dataset, its raw files' included — the key prefix to invalidate after a write. */
        previews: (rid: Dataset.Rid) => ({
            queryKey: ['datasets', 'preview', rid] as const,
        }),
    }

    public override cleanup(): void {
        this.setState({
            datasets: {},
        })
    }
}

export const DatasetsSDK = SDK.get<DatasetsSDKImpl>('Datasets')

export namespace DatasetsSDK {

    export type State = {
        datasets: Record<Dataset.Rid, Dataset>
    }

    export type Actions = DatasetsActions
    export type Dialogs = _DatasetsSDKDialogs
}
