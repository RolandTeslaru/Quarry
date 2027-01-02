import { Fragment, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { AnimateDimensions } from '@quarry/standard-ui/foundations/animateDimensions'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import type { Library } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceRoute } from '@/routes/shell.layout/components/apps'

interface Props {
    rid:   Library.Resource.Rid
    /** A crumb before the resource's folders: the app's own root, as the Library's. */
    root?: ReactNode
    /** The most characters a whole path takes. Past it, only the first folder and the name show. */
    maxLength?: number
}



/** An app navbar's breadcrumbs for a library resource: its folders, then its name as the title. */
export function ResourceBreadcrumbs({ rid, root, maxLength = 40 }: Props) {

    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, rid),
        query => [query.resource.getPath(rid)],
    )

    const names  = path.map(resource => resource.name)
    const length = names.join('').length

    let folders = path.slice(0, -1)
    let hidden: typeof folders = []

    if (length > maxLength) {
        hidden  = folders.slice(1)
        folders = folders.slice(0, 1)
    }

    const isLoading = pathRequest.isPending && !names.length

    return (
        <AnimateDimensions width shrinkToFit>
            <App.Nav.Breadcrumbs>
                {root && (
                    <>
                        <Breadcrumb.Item>{root}</Breadcrumb.Item>
                        <Breadcrumb.Separator />
                    </>
                )}

                {folders.map(folder => (
                    <Fragment key={folder.rid}>
                        <Breadcrumb.Item>
                            <Breadcrumb.Link asChild>
                                <Link {...resourceRoute(folder.type, folder.rid)} title={folder.name}>{folder.name}</Link>
                            </Breadcrumb.Link>
                        </Breadcrumb.Item>
                        <Breadcrumb.Separator />
                    </Fragment>
                ))}

                {hidden.length > 0 && (
                    <>
                        <Breadcrumb.Item>
                            <HiddenFolders folders={hidden} />
                        </Breadcrumb.Item>
                        <Breadcrumb.Separator />
                    </>
                )}

                {isLoading && <PathSkeleton />}

                {!isLoading && (
                    <Breadcrumb.Item>
                        <App.Nav.Title>{names.at(-1) ?? 'Not found'}</App.Nav.Title>
                    </Breadcrumb.Item>
                )}
            </App.Nav.Breadcrumbs>
        </AnimateDimensions>
    )
}



interface HiddenFoldersProps {
    folders: Library.Resource.Base[]
}

// The "…" in a long path: a menu of the folders it stands for, from the top down.
function HiddenFolders({ folders }: HiddenFoldersProps) {
    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='icon-xxs' icon='more' aria-label='Show the folders in between' />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='start'>
                {folders.map(folder => (
                    <DropdownMenu.Item key={folder.rid} asChild>
                        <Link {...resourceRoute(folder.type, folder.rid)}>
                            <ResourceIcon type={folder.type} />
                            {folder.name}
                        </Link>
                    </DropdownMenu.Item>
                ))}
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}



// A folder and a name: the least a path has.
function PathSkeleton() {
    return (
        <>
            <Breadcrumb.Item className='h-5 min-w-0'>
                <Skeleton role='status' aria-label='Loading the path' className='h-3.5 w-28' />
            </Breadcrumb.Item>
            <Breadcrumb.Separator />
            <Breadcrumb.Item className='h-5 min-w-0'>
                <Skeleton className='h-3.5 w-36' />
            </Breadcrumb.Item>
        </>
    )
}
