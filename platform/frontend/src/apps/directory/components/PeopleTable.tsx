import { Link } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Table } from '@quarry/standard-ui/foundations/table'
import type { Identity } from '@quarry/shared/domain'
import { UserAvatar } from '@/SDKs/IdentitySDK/ui/UserAvatar'
import { DateTime } from '@/components/DateTime'
import { WORKSPACE_ROLE_LABELS } from '../constants'

interface PeopleTableProps {
    users: Identity.User[]
}

/** People by name, each linking to their profile. */
export function PeopleTable({ users }: PeopleTableProps) {
    return (
        <Table.Root>
            <Table.Header>
                <Table.Row>
                    <Table.Head>Name</Table.Head>
                    <Table.Head>Email</Table.Head>
                    <Table.Head>Role</Table.Head>
                    <Table.Head>Member since</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {users.map(user => (
                    <Table.Row key={user.rid}>
                        <Table.Cell>
                            <Button asChild variant='minimal' icon={<UserAvatar user={user} size='sm' />} className='-ml-2 px-2'>
                                <Link to='/directory/users/$rid' params={{ rid: user.rid }}>{user.displayName}</Link>
                            </Button>
                        </Table.Cell>
                        <Table.Cell>{user.email}</Table.Cell>
                        <Table.Cell>
                            {WORKSPACE_ROLE_LABELS[user.workspaceRole]}
                            {user.deactivatedAt && <span className='type-secondary'> · Deactivated</span>}
                        </Table.Cell>
                        <Table.Cell className='whitespace-nowrap'><DateTime value={user.createdAt} /></Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
    )
}
