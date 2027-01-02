import { useRouter } from '@tanstack/react-router'
import { Library } from '@quarry/shared/domain'
import { resourceRoute } from '@/routes/shell.layout/components/apps'

// What the items need of it: a list's summary will do.
export type MenuResource = Pick<Library.Resource.Base, 'rid' | 'name' | 'type' | 'parentRid'>



// Where it opens: a project or folder in the Library, anything else in its own app.
export function useResourceUrl({ rid, type }: MenuResource): string {

    const router = useRouter()

    if (Library.Resource.CONTAINERS.includes(type))
        return router.buildLocation({
            to:     '/library/$rid',
            params: { rid },
        }).href

    return router.buildLocation(resourceRoute(type, rid)).href
}
