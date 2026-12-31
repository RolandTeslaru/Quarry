import { Fragment, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import type { Library } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { resourceRoute } from '@/routes/shell.layout/components/apps'

interface Props {
    rid:   Library.Resource.Rid
    /** A crumb before the resource's folders: the app's own root, as the Library's. */
    root?: ReactNode
    /** The most characters the folders and the name take together; past it, the folders are cut short, never the name. */
    limit?: number
}

/** Every app's default: a path stays on one line of the navbar. */
const DEFAULT_LIMIT = 30

/** An app navbar's breadcrumbs for a library resource: its folders, then its name as the title. */
export function ResourceBreadcrumbs({ rid, root, limit = DEFAULT_LIMIT }: Props) {
    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, rid),
        query => [query.resource.getPath(rid)],
    )

    const resource = path.at(-1)
    const ancestors = path.slice(0, -1)
    const name = resource?.name ?? (pathRequest.isPending ? 'Loading…' : 'Not found')

    const room = limit - name.length
    const crumbs = fitCrumbs(ancestors, room)
    const shortened = crumbs.length < ancestors.length || crumbs.at(-1)?.label !== ancestors.at(-1)?.name

    return (
        <App.Nav.Breadcrumbs>
            {root && (
                <>
                    <Breadcrumb.Item>{root}</Breadcrumb.Item>
                    <Breadcrumb.Separator />
                </>
            )}

            {crumbs.map(({ ancestor, label }) => (
                <Fragment key={ancestor.rid}>
                    <Breadcrumb.Item>
                        <Breadcrumb.Link asChild>
                            <Link {...resourceRoute(ancestor.type, ancestor.rid)} title={ancestor.name}>{label}</Link>
                        </Breadcrumb.Link>
                    </Breadcrumb.Item>
                    <Breadcrumb.Separator />
                </Fragment>
            ))}

            {shortened && (
                <>
                    <Breadcrumb.Item title={ancestors.map(ancestor => ancestor.name).join(' / ')}>…</Breadcrumb.Item>
                    <Breadcrumb.Separator />
                </>
            )}

            <Breadcrumb.Item>
                <App.Nav.Title>{name}</App.Nav.Title>
            </Breadcrumb.Item>
        </App.Nav.Breadcrumbs>
    )
}

// The folders that fit in `room` characters, from the top: each whole while it fits, the one that runs over cut short
// to what's left, the rest left out.
function fitCrumbs<Ancestor extends { name: string }>(ancestors: Ancestor[], room: number) {
    const crumbs: { ancestor: Ancestor, label: string }[] = []

    for (const ancestor of ancestors) {
        if (room <= 0)
            break

        crumbs.push({ ancestor, label: ancestor.name.slice(0, room) })
        room -= ancestor.name.length
    }

    return crumbs
}
