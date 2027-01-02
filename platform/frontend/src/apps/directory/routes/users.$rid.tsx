import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Identity } from '@quarry/shared/domain'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { Copyable } from '@/components/Copyable'
import { DateTime } from '@/components/DateTime'
import { Detail, Details } from '@/components/Details'
import { WORKSPACE_ROLE_LABELS } from '../constants'
import { directoryApp } from '../definition'

export const Route = createFileRoute('/_shell/directory/users/$rid')({
    params: {
        parse: params => {
            const parsed = Identity.User.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // Someone not in the workspace is a 404: the route's not-found.
    loader: async ({ params }) => {
        const users = await IdentitySDK.fetch(IdentitySDK.query.users.getAll)

        if (!users[params.rid])
            throw notFound()
    },
    component: ProfileRoute,
})

/** A user's profile: who they are, how to reach them, and what they are in the workspace. */
function ProfileRoute() {
    const { rid } = Route.useParams()

    const [, [usersRequest]] = IdentitySDK.useWith(() => null, query => [query.users.getAll])

    // Read by the loader.
    const user = usersRequest.data![rid]!

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={directoryApp.glyph} />
                    <App.Nav.Rows>
                        <App.Nav.Breadcrumbs>
                            <Breadcrumb.Item>
                                <Breadcrumb.Link asChild>
                                    <Link to='/directory'>Directory</Link>
                                </Breadcrumb.Link>
                            </Breadcrumb.Item>
                            <Breadcrumb.Separator />
                            <Breadcrumb.Item>
                                <App.Nav.Title>{user.displayName}</App.Nav.Title>
                            </Breadcrumb.Item>
                        </App.Nav.Breadcrumbs>
                    </App.Nav.Rows>
                </App.Nav.Start>
            </App.Nav>

            <App.Content>
                <div className='mx-auto flex w-full max-w-225 flex-col px-6 pt-8 pb-6'>
                    <IdCard user={user} />
                </div>
            </App.Content>
        </App.Overlay>
    )
}

/** The user as an ID card: their picture beside the facts, their RID along the bottom. */
function IdCard({ user }: { user: Identity.User }) {
    return (
        <Card.Root className='grid grid-cols-[1fr_2fr] gap-0 py-0'>
            <div className='p-4'>
                <div className='grid aspect-square place-items-center rounded-md bg-orange-500/15 text-orange-600'>
                    <Icon name='person' size={112} classic />
                </div>
            </div>

            <div className='flex min-w-0 flex-col justify-center gap-3 py-4 pr-4'>
                <h1 className='truncate type-page-title'>{user.displayName}</h1>
                <Details>
                    <Detail label='Email'>{user.email}</Detail>
                    <Detail label='Role'>{WORKSPACE_ROLE_LABELS[user.workspaceRole]}</Detail>
                    <Detail label='Status'><Status user={user} /></Detail>
                    <Detail label='Member since'><DateTime value={user.createdAt} /></Detail>
                </Details>
            </div>

            <div className='col-span-2 border-t px-4 py-3'>
                <Copyable value={user.rid} what='RID' />
            </div>
        </Card.Root>
    )
}

function Status({ user }: { user: Identity.User }) {
    if (!user.deactivatedAt)
        return 'Active'

    return <>Deactivated <DateTime value={user.deactivatedAt} /></>
}
