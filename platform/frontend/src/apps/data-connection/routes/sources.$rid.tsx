import { createFileRoute, notFound } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { DataConnection } from '@quarry/shared/domain'
import { SourceApp } from '@/apps/data-connection/components/SourceApp'
import { DataConnectionSDK } from '@/SDKs/DataConnectionSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { orNotFound } from '@/utils/loader'
import { dataConnectionApp } from '../definition'

/**
 * What the content shows: a table (`?schema=public&table=customers`), or a folder of a source holding files
 * (`?folder=exports/orders/`, `/` for the root). Neither means the syncs.
 */
export interface SourceSearch {
    schema?: string
    table?:  string
    folder?: string
}

export const Route = createFileRoute('/_shell/data-connection/sources/$rid')({
    // A table needs both halves; half of one is none.
    validateSearch: (search: Record<string, unknown>): SourceSearch => {
        if (typeof search.schema === 'string' && typeof search.table === 'string')
            return { schema: search.schema, table: search.table }

        if (typeof search.folder === 'string')
            return { folder: search.folder }

        return {}
    },
    params: {
        parse: params => {
            const parsed = DataConnection.Source.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // Entering opens the source: its data and the audit `open` in one request; then its runs
    // go live until it closes (DataConnectionSDK decides what open means). A hover (preload)
    // only reads; a search change (stay) does neither.
    loader: async ({ params, cause }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        if (cause === 'enter')
            await orNotFound(DataConnectionSDK.actions.source.open(params.rid, dataConnectionApp.id))
        else if (cause === 'preload')
            await DataConnectionSDK.prefetch(DataConnectionSDK.query.source.get(params.rid))
    },
    // Its SDK imported here, not at the top: onLeave stays in the main bundle with the route tree. The loader
    // loaded it already.
    onLeave: async match => {
        const { DataConnectionSDK } = await import('@/SDKs/DataConnectionSDK/sdk')

        DataConnectionSDK.actions.source.close(match.params.rid)
    },
    // A preload is only a read: a click after a hover must still run the loader, to open.
    preloadStaleTime: 0,
    component: SourceRoute,
})

function SourceRoute() {
    const { rid } = Route.useParams()
    const { schema, table, folder } = Route.useSearch()

    // The root is "/" in the URL, the prefix "" to the source.
    const prefix = folder === '/' ? '' : folder

    return (
        <SourceApp
            key={rid}
            rid={rid}
            table={schema && table ? { schema, name: table } : null}
            folder={prefix ?? null}
        />
    )
}
