import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { ObjectExplorer, Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { ObjectExplorerSDK } from '@/SDKs/ObjectExplorerSDK/sdk'
import { orNotFound } from '@/utils/loader'
import { ExplorationApp } from '../components/ExplorationApp'
import { objectExplorerApp } from '../definition'

export const Route = createFileRoute('/_shell/object-explorer/$rid')({
    validateSearch: z.object({
        tab:     z.enum(['quick', 'advanced']).optional(),
        text:    z.coerce.string().optional(),
        filters: Ontology.Query.Scope.shape.filters.unwrap().optional(),
        sort:    Ontology.Query.Sort.optional(),
        offset:  z.number().int().nonnegative().optional(),
    }),
    params: {
        parse: params => {
            const parsed = ObjectExplorer.Exploration.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    loader: async ({ params, cause, abortController }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        const { exploration } = ObjectExplorerSDK.state

        // Going from one exploration straight to another is a 'stay'.
        if (cause === 'enter' || exploration?.rid !== params.rid)
            await orNotFound(
                ObjectExplorerSDK.actions.exploration.open(params.rid, objectExplorerApp.id, abortController.signal),
            )
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    // The page renders the open exploration, so neither a hover nor an earlier visit can stand in for the loader.
    preload:          false,
    gcTime:           0,
    component:        ExplorationRoute,
})



function ExplorationRoute() {
    const { rid } = Route.useParams()

    return <ExplorationApp key={rid} />
}
