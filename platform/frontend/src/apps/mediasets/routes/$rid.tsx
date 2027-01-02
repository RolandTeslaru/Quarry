import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { Catalog, Mediaset } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { orNotFound } from '@/utils/loader'
import { MediasetApp } from '../components/MediasetApp'
import { mediasetsApp } from '../definition'

export const Route = createFileRoute('/_shell/mediasets/$rid')({
    validateSearch: z.object({
        search:  z.coerce.string().optional(),
        version: z.number().int().positive().pipe(Catalog.Transaction.Sequence).optional(),
    }),
    params: {
        parse: params => {
            const parsed = Mediaset.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    loader: async ({ params, cause }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        if (cause === 'enter')
            await orNotFound(MediasetsSDK.actions.mediaset.open(params.rid, mediasetsApp.id))
        else if (cause === 'preload')
            await MediasetsSDK.prefetch(MediasetsSDK.query.mediaset.get(params.rid))
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    preloadStaleTime: 0,
    component:        MediasetRoute,
})



function MediasetRoute() {

    const { rid }                  = Route.useParams()
    const { search = '', version } = Route.useSearch()

    // Selection belongs to one version, even when navigating with Back or Forward.
    const key = `${rid}:${version ?? 'latest'}`

    return (
        <MediasetApp
            key={key}
            rid={rid}
            search={search}
            sequence={version}
        />
    )
}
