import { Link } from '@tanstack/react-router'
import type { Identity } from '@quarry/shared/domain'
import { IdentitySDK } from '../sdk'

interface Props {
    rid: Identity.User.Rid
}

/** A user by name, linking to their profile in Directory: inline, underlined on hover like the links beside it. */
export function UserLink({ rid }: Props) {
    const [, [usersRequest]] = IdentitySDK.useWith(() => null, query => [query.users.getAll])

    if (usersRequest.isPending)
        return '…'

    const user = usersRequest.data?.[rid]

    // No longer in the workspace.
    if (!user)
        return 'someone you can’t see'

    return (
        <Link to='/directory/users/$rid' params={{ rid }} className='hover:underline'>
            {user.displayName}
        </Link>
    )
}
