import { useNavigate } from '@tanstack/react-router'
import type { Identity } from '@quarry/shared/domain'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { UserAvatar } from '@/SDKs/IdentitySDK/ui/UserAvatar'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { WORKSPACE_ROLE_LABELS } from '../constants'

const COLUMNS: DataListView.Column<Identity.API.Users.List.Request>[] = [
    { label: 'Name', sort: 'displayName' },
    { label: 'Email', sort: 'email', className: 'w-60' },
    { label: 'Role', className: 'w-28' },
    { label: 'Member since', sort: 'createdAt', direction: 'desc', className: 'w-44' },
]

interface Props {
    list:         DataListView.List<Identity.API.Users.List.Request>
    'aria-label': string
}

/** The workspace's people, or its internal accounts; a row opens their profile. */
export function PeopleTable({ list, 'aria-label': label }: Props) {
    const navigate = useNavigate()

    const [, [request]] = IdentitySDK.useWith(
        () => null,
        query => [query.users.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label={label}
                items={request.data?.users}
                columns={COLUMNS}
                empty='Nobody here yet.'
            >
                {user => (
                    <ListView.Row key={user.rid} onClick={() => void navigate({ to: '/directory/users/$rid', params: { rid: user.rid } })}>
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <UserAvatar user={user} size='sm' />
                                <span className='truncate'>{user.displayName}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{user.email}</ListView.Cell>
                        <ListView.Cell secondary>
                            {WORKSPACE_ROLE_LABELS[user.workspaceRole]}
                            {user.deactivatedAt && ' · Deactivated'}
                        </ListView.Cell>
                        <ListView.Cell secondary><DateTime value={user.createdAt} /></ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}
