import type { Identity } from '@quarry/shared/domain'

export const WORKSPACE_ROLE_LABELS: Record<Identity.User.WorkspaceRole, string> = {
    member: 'Member',
    admin:  'Admin',
}
