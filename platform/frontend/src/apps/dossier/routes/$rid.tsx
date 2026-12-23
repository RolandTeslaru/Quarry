import { createFileRoute, notFound } from '@tanstack/react-router'
import { Dossier } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { orNotFound } from '@/utils/loader'
import { DossierApp } from '../components/DossierApp'
import { dossierApp } from '../definition'

export const Route = createFileRoute('/_shell/dossier/$rid')({
    params: {
        parse: params => {
            const parsed = Dossier.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    loader: async ({ params, cause }) => {
        if (cause === 'enter')
            await orNotFound(DossierSDK.actions.open(params.rid, dossierApp.id))
        else if (cause === 'preload')
            await DossierSDK.prefetch(DossierSDK.query.dossier(params.rid))
    },
    onLeave: async match => {
        const { DossierSDK } = await import('@/SDKs/DossierSDK/sdk')

        await DossierSDK.actions.flush(match.params.rid)
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    preloadStaleTime: 0,
    component:        DossierRoute,
})



function DossierRoute() {
    const { rid } = Route.useParams()

    return <DossierApp key={rid} rid={rid} />
}
