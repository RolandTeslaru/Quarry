import { Link } from '@tanstack/react-router'
import { Fragment, type ReactNode } from 'react'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import type { Library } from '@quarry/shared/domain'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { UserLink } from '@/SDKs/IdentitySDK/ui/UserLink'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ago, dateTime } from '@/utils/format'

// Rows the skeleton draws on the left.
const SKELETON_ROWS = [0, 1, 2, 3]

interface Props {
    resource: Library.Resource.Base
    /** The type's own rows, before its description and location. */
    children?: ReactNode
}

/** A type's details: its own rows, description and place on the left; when it was made and changed, and its RID, on the right. */
export function MetadataCard({ resource, children }: Props) {
    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, resource.rid),
        query => [query.resource.getPath(resource.rid)],
    )

    const [, [usersRequest]] = IdentitySDK.useWith(() => null, query => [query.users.getAll])

    if (pathRequest.isPending || usersRequest.isPending)
        return <MetadataSkeleton />

    return (
        <Card.Root className='grid grid-cols-[1fr_20rem] gap-0 py-0'>
            <Details className='grid-cols-[9rem_1fr] p-4'>
                {children}
                <Detail label='Description'>
                    {resource.description ?? <span className='text-muted-foreground'>No description</span>}
                </Detail>
                <Detail label='Location'>
                    <span className='flex min-w-0 flex-wrap items-center gap-x-1'>
                        {path.slice(0, -1).map(ancestor => (
                            <Fragment key={ancestor.rid}>
                                <span className='text-muted-foreground'>/</span>
                                <Link {...resourceRoute(ancestor.type, ancestor.rid)} className='truncate hover:underline'>
                                    {ancestor.name}
                                </Link>
                            </Fragment>
                        ))}
                    </span>
                </Detail>
            </Details>

            <Details className='content-start border-l p-4'>
                <Detail label='Created'>
                    <span title={dateTime(resource.createdAt)}>
                        {ago(resource.createdAt)} by {resource.createdBy ? <UserLink rid={resource.createdBy} /> : 'the system'}
                    </span>
                </Detail>
                <Detail label='Last edited'>
                    <span title={dateTime(resource.updatedAt)}>{ago(resource.updatedAt)}</span>
                </Detail>
                <Detail label='RID'>
                    <Copyable value={resource.rid} what='RID' />
                </Detail>
            </Details>
        </Card.Root>
    )
}

/** The card's shape while it loads. */
function MetadataSkeleton() {
    return (
        <Card.Root className='grid grid-cols-[1fr_20rem] gap-0 py-0' role='status' aria-label='Loading details'>
            <Details className='grid-cols-[9rem_1fr] p-4'>
                {SKELETON_ROWS.map(row => (
                    <Fragment key={row}>
                        <Skeleton className='h-4 w-20' />
                        <Skeleton className='h-4 w-48' />
                    </Fragment>
                ))}
            </Details>
            <div className='border-l p-4'>
                <Skeleton className='h-4 w-40' />
            </div>
        </Card.Root>
    )
}
