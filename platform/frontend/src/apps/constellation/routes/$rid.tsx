import { createFileRoute, notFound } from '@tanstack/react-router'
import { Constellation } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { orNotFound } from '@/utils/loader'
import { ConstellationApp } from '../components/ConstellationApp'
import { constellationApp } from '../definition'

export const Route = createFileRoute('/_shell/constellation/$rid')({
    params: {
        parse: params => {
            const parsed = Constellation.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    loader: async ({ params, cause, abortController }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        // Going from one constellation straight to another is a 'stay'.
        if (cause === 'enter' || ConstellationSDK.state.document?.meta.rid !== params.rid)
            await orNotFound(ConstellationSDK.actions.open(params.rid, constellationApp.id, abortController.signal))
    },
    onLeave: async () => {
        const { ConstellationSDK } = await import('@/SDKs/ConstellationSDK/sdk')

        await ConstellationSDK.actions.flush()
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    // The page renders what the loader opened, so neither a hover nor an earlier visit can stand in for it.
    preload:          false,
    gcTime:           0,
    component:        ConstellationRoute,
})



function ConstellationRoute() {
    const { rid } = Route.useParams()

    return <ConstellationApp key={rid} />
}
