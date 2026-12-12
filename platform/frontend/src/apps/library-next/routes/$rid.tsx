import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { orNotFound } from '@/utils/loader'
import { Explorer } from '../components/Explorer'
import { libraryNextApp } from '../definition'

export const Route = createFileRoute('/_shell/library-next/$rid')({
    params: {
        parse: params => {
            const rid = Library.Resource.Rid.safeParse(params.rid)

            if (!rid.success)
                throw notFound()

            return { rid: rid.data }
        },
    },
    beforeLoad: ({ params }) => {
        const type = Library.Resource.getType(params.rid)

        if (!Library.Resource.CONTAINERS.includes(type))
            throw redirect(resourceRoute(type, params.rid))
    },
    loader: async ({ params, cause }) => {
        if (cause === 'enter')
            await orNotFound(LibrarySDK.actions.resource.open(params.rid, libraryNextApp.id))
    },
    preloadStaleTime: 0,
    component: FolderRoute,
})



function FolderRoute() {

    const { rid }  = Route.useParams()
    const { view } = Route.useSearch()

    return <Explorer cwd={rid} view={view} />
}
