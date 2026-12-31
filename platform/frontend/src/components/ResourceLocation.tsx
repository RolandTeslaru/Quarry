import { Link } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { resourceRoute } from '@/routes/shell.layout/components/apps'

/** Where a resource lives, on one line: its folders as a path, cut off with "…", opening the folder it's in. */
export function ResourceLocation({ rid }: { rid: Library.Resource.Rid }) {
    const [path] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, rid),
        query => [query.resource.getPath(rid)],
    )

    const ancestors = path.slice(0, -1)
    const folder = ancestors.at(-1)

    if (!folder)
        return '…'

    const names = ancestors.map(ancestor => ancestor.name)
    const fullPath = `/ ${names.join(' / ')}`

    return (
        <Link {...resourceRoute(folder.type, folder.rid)} title={fullPath} className='block truncate hover:underline'>
            {fullPath}
        </Link>
    )
}
