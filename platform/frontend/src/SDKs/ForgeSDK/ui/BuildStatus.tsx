import type { ReactNode } from 'react'
import { Badge, type BadgeProps } from '@quarry/standard-ui/foundations/Badge'
import { LazyTooltip } from '@quarry/standard-ui/foundations/LazyTooltip'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import type { Forge } from '@quarry/shared/domain'

interface BuildStatusLook {
    label:   string
    icon:    IconName
    variant: NonNullable<BadgeProps['variant']>
}

/** How each build status shows: its badge. */
export const BUILD_STATUSES: Record<Forge.Build.Status, BuildStatusLook> = {
    running:   { label: 'Running',   icon: 'time',    variant: 'active' },
    succeeded: { label: 'Succeeded', icon: 'tick',    variant: 'success' },
    failed:    { label: 'Failed',    icon: 'error',   variant: 'destructive' },
    canceled:  { label: 'Canceled',  icon: 'disable', variant: 'secondary' },
}

// Each on its own, without its badge. Their own size and colour: a menu sets both on icons that don't insist.
export const BUILD_STATUS_ICONS: Record<Forge.Build.Status, ReactNode> = {
    running:   <Spinner className='size-3.5' />,
    succeeded: <Icon name='tick-circle' filled className='size-3.5 text-emerald-600!' />,
    failed:    <Icon name='error' filled className='size-3.5 text-destructive!' />,
    canceled:  <Icon name='disable' className='size-3.5 text-muted-foreground' />,
}

interface BuildStatusProps {
    status: Forge.Build.Status
}

export function BuildStatus({ status }: BuildStatusProps) {
    const look = BUILD_STATUSES[status]

    return (
        <Badge variant={look.variant}>
            <Icon name={look.icon} />
            {look.label}
        </Badge>
    )
}

/** Its status as an icon alone, named on hover: a list's row. */
export function BuildStatusIcon({ status }: BuildStatusProps) {
    const { label } = BUILD_STATUSES[status]

    return (
        <LazyTooltip content={label}>
            <span className='inline-flex align-middle' role='img' aria-label={label}>{BUILD_STATUS_ICONS[status]}</span>
        </LazyTooltip>
    )
}
