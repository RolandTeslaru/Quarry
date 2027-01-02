import { createFileRoute, notFound } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { Dataset } from '@quarry/shared/domain'
import { DatasetApp } from '@/apps/datasets/components/DatasetApp'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { orNotFound } from '@/utils/loader'
import { datasetsApp } from '../definition'

export const Route = createFileRoute('/_shell/datasets/$rid')({
    params: {
        parse: params => {
            const parsed = Dataset.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // Entering opens the dataset: its data and the audit `open` in one request. A hover
    // (preload) fetches only the metadata — the view and rows are audited reads; a search
    // change (stay) does neither.
    loader: async ({ params, cause }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        if (cause === 'enter')
            await orNotFound(DatasetsSDK.actions.dataset.open(params.rid, datasetsApp.id))
        else if (cause === 'preload')
            await DatasetsSDK.prefetch(DatasetsSDK.query.dataset.get(params.rid))
    },
    // A preload is only a read: a click after a hover must still run the loader, to open.
    preloadStaleTime: 0,
    component: DatasetRoute,
})

function DatasetRoute() {
    const { rid } = Route.useParams()

    return <DatasetApp key={rid} rid={rid} />
}
