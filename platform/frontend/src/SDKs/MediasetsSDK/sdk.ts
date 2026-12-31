import type { Catalog, Mediaset } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { MediasetsActions } from './actions'
import { _createMediasetsDialogs_, type _MediasetsSDKDialogs } from './dialogs'

const LATEST_VERSION_STALE_MS = 30_000

@SDK('Mediasets')
export class MediasetsSDKImpl extends BaseSDK<MediasetsSDK.State> {

    public readonly useStore: BaseSDK.Store<MediasetsSDK.State> = createWithEqualityFn(
        immer<MediasetsSDK.State>(() => ({
            mediasets: {},
        })),
        shallow,
    )



    public readonly actions: MediasetsSDK.Actions = new MediasetsActions(this)



    public readonly dialogs: MediasetsSDK.Dialogs = _createMediasetsDialogs_()



    public override readonly query = {
        /** Every list of mediasets: the key prefix to invalidate after a write. */
        mediasets: {
            queryKey: ['mediasets', 'list'] as const,
        },

        mediaset: {
            /** A page of the mediasets the user can see. The last page stays until the next one is in. */
            list: (request: Mediaset.API.List.Request) => ({
                queryKey:        ['mediasets', 'list', 'page', request] as const,
                queryFn:         () => this.actions.mediaset.list(request),
                placeholderData: keepPreviousData,
            }),

            get: (rid: Mediaset.Rid) => ({
                queryKey: ['mediasets', rid] as const,
                queryFn:  () => this.actions.mediaset.get(rid),
            }),

            getVersion: (rid: Mediaset.Rid, sequence?: Catalog.Transaction.Sequence) => ({
                queryKey:  ['mediasets', rid, 'version', sequence ?? 'latest'] as const,
                queryFn:   () => this.actions.mediaset.getVersion(rid, sequence),
                staleTime: sequence === undefined ? LATEST_VERSION_STALE_MS : Infinity,
            }),
        },

        item: {
            getHistory: (rid: Mediaset.Rid, logicalPath: string) => ({
                queryKey: ['mediasets', rid, 'history', logicalPath] as const,
                queryFn:  () => this.actions.item.getHistory(rid, logicalPath),
            }),

            getMany: (rids: Mediaset.Item.Rid[]) => ({
                queryKey: ['mediasets', 'items', rids] as const,
                queryFn:  () => this.actions.item.getMany(rids),
                enabled:  rids.length > 0,
            }),

            // An item's file never changes.
            getPageCount: (rid: Mediaset.Item.Rid) => ({
                queryKey:  ['mediasets', 'page-count', rid] as const,
                queryFn:   () => this.actions.item.getPageCount(rid),
                staleTime: Infinity,
            }),

            getThumbnail: (rid: Mediaset.Item.Rid, size: Mediaset.Thumbnail.Size, page: Mediaset.Item.Page = 1) => ({
                queryKey: ['mediasets', 'thumbnail', rid, size, page] as const,
                queryFn:  () => this.actions.item.getThumbnail(rid, size, page),
            }),

            // Originals can be large. Release them when the preview closes.
            getContent: (rid: Mediaset.Item.Rid) => ({
                queryKey: ['mediasets', 'original', rid] as const,
                queryFn:  () => this.actions.item.getContent(rid),
                gcTime:   0,
            }),
        },
    }



    public override cleanup(): void {
        this.setState({ mediasets: {} })
    }
}



export const MediasetsSDK = SDK.get<MediasetsSDKImpl>('Mediasets')

export namespace MediasetsSDK {

    export type State = {
        mediasets: Record<Mediaset.Rid, Mediaset>
    }

    export type Actions = MediasetsActions
    export type Dialogs = _MediasetsSDKDialogs
}
