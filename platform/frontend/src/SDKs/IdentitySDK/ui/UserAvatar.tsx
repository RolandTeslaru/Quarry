import type { ComponentProps } from 'react'
import { Avatar, AvatarFallback } from '@quarry/standard-ui/foundations/avatar'
import type { Identity } from '@quarry/shared/domain'

interface Props {
    user:  Identity.User
    size?: ComponentProps<typeof Avatar>['size']
}

/** A user's round mark: their initials, until users have pictures. */
export function UserAvatar({ user, size }: Props) {
    return (
        <Avatar size={size}>
            <AvatarFallback>{getInitials(user.displayName)}</AvatarFallback>
        </Avatar>
    )
}

/** "Roland Teslaru" → "RT", "roland.teslaru" → "R". */
function getInitials(name: string): string {
    const words = name.trim().split(/\s+/)
    const initials = words.slice(0, 2).map(word => word.charAt(0))

    return initials.join('').toUpperCase()
}
