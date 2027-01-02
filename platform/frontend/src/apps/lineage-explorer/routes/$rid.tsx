import { createFileRoute, notFound } from '@tanstack/react-router'
import { LineageExplorer } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { ExplorationApp } from '@/apps/lineage-explorer/components/ExplorationApp'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LineageExplorerSDK } from '@/SDKs/LineageExplorerSDK/sdk'
import { orNotFound } from '@/utils/loader'
import { lineageExplorerApp } from '../definition'

export const Route = createFileRoute('/_shell/lineage-explorer/$rid')({
    params: {
        parse: params => {
            const parsed = LineageExplorer.Exploration.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // Opens the exploration: its graph, read now, becomes the current one, and the audit `open` is recorded.
    loader: async ({ params, cause, abortController }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        // Going from one exploration straight to another is a 'stay'.
        if (cause === 'enter' || LineageExplorerSDK.state.document?.exploration.rid !== params.rid)
            await orNotFound(LineageExplorerSDK.actions.exploration.open(params.rid, lineageExplorerApp.id, abortController.signal))
    },
    // Its SDK imported here, not at the top: onLeave stays in the main bundle with the route tree. The loader
    // loaded it already.
    onLeave: async () => {
        const { LineageExplorerSDK } = await import('@/SDKs/LineageExplorerSDK/sdk')

        await LineageExplorerSDK.actions.exploration.flush()
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    // The page renders what the loader opened, so neither a hover nor an earlier visit can stand in for it.
    preload:          false,
    gcTime:           0,
    component:        ExplorationRoute,
})

function ExplorationRoute() {
    const { rid } = Route.useParams()

    return <ExplorationApp key={rid} rid={rid} />
}
