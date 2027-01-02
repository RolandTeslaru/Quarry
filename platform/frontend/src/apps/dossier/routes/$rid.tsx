import { createFileRoute, notFound } from '@tanstack/react-router'
import { Dossier } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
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
    loader: async ({ params, cause, abortController }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        // Going from one dossier straight to another is a 'stay'.
        if (cause === 'enter' || DossierSDK.state.dossier?.rid !== params.rid)
            await orNotFound(DossierSDK.actions.open(params.rid, dossierApp.id, abortController.signal))
    },
    onLeave: async () => {
        const { DossierSDK } = await import('@/SDKs/DossierSDK/sdk')

        await DossierSDK.actions.flush()
    },
    pendingComponent: App.Pending,
    pendingMs:        0,
    // The page renders what the loader opened, so neither a hover nor an earlier visit can stand in for it.
    preload:          false,
    gcTime:           0,
    component:        DossierRoute,
})



function DossierRoute() {

    // Not the URL's: the loader can open the next dossier while the previous one's page is still up.
    const rid = DossierSDK.useStore(state => state.dossier!.rid)

    return <DossierApp key={rid} />
}
