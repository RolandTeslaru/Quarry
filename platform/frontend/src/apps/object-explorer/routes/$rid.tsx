import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { ObjectExplorer, Ontology } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { ObjectExplorerSDK } from '@/SDKs/ObjectExplorerSDK/sdk'
import { orNotFound } from '@/utils/loader'
import { ExplorationApp } from '../components/ExplorationApp'
import { objectExplorerApp } from '../definition'

export const Route = createFileRoute('/_shell/object-explorer/$rid')({
    validateSearch: z.object({
        tab:     z.enum(['quick', 'advanced']).optional(),
        text:    z.coerce.string().optional(),
        filters: Ontology.Quicksearch.Request.shape.filters.unwrap().optional(),
        sort:    Ontology.Quicksearch.Sort.optional(),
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
    loader: async ({ params, cause }) => {
        if (cause === 'enter')
            await orNotFound(ObjectExplorerSDK.actions.exploration.open(params.rid, objectExplorerApp.id))
        else if (cause === 'preload')
            await ObjectExplorerSDK.prefetch(ObjectExplorerSDK.query.exploration(params.rid))
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    preloadStaleTime: 0,
    component:        ExplorationRoute,
})



function ExplorationRoute() {
    const { rid } = Route.useParams()

    return <ExplorationApp key={rid} rid={rid} />
}
