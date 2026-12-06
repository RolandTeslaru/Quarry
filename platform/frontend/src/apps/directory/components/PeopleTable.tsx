import { useNavigate } from '@tanstack/react-router'
import type { Identity } from '@quarry/shared/domain'
import { UserAvatar } from '@/SDKs/IdentitySDK/ui/UserAvatar'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { WORKSPACE_ROLE_LABELS } from '../constants'

interface PeopleTableProps {
    users: Identity.User[]
}

/** People by name; a row opens their profile. */
export function PeopleTable({ users }: PeopleTableProps) {
    const navigate = useNavigate()

    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-48'>Email</ListView.Column>
                <ListView.Column className='w-28'>Role</ListView.Column>
                <ListView.Column className='w-44'>Member since</ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {users.map(user => (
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
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}
