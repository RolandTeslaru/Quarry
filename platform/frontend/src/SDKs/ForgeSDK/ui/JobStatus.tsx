import { Badge, type BadgeProps } from '@quarry/standard-ui/foundations/Badge'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Forge } from '@quarry/shared/domain'

interface JobStatusLook {
    label:   string
    icon:    IconName
    variant: NonNullable<BadgeProps['variant']>
    /** Its icon's colour on its own, as a list shows it. */
    tone:    string
}

/** How each job status shows: its badge, or its icon alone. */
const JOB_STATUSES: Record<Forge.Job.Status, JobStatusLook> = {
    waiting:   { label: 'Waiting',   icon: 'time',    variant: 'secondary',   tone: 'text-muted-foreground' },
    queued:    { label: 'Queued',    icon: 'time',    variant: 'secondary',   tone: 'text-amber-600' },
    running:   { label: 'Running',   icon: 'refresh', variant: 'active',      tone: 'text-sky-600' },
    succeeded: { label: 'Succeeded', icon: 'tick',    variant: 'success',     tone: 'text-emerald-600' },
    failed:    { label: 'Failed',    icon: 'error',   variant: 'destructive', tone: 'text-destructive' },
    canceled:  { label: 'Canceled',  icon: 'disable', variant: 'secondary',   tone: 'text-muted-foreground' },
}

interface Props {
    status: Forge.Job.Status
}

export function JobStatus({ status }: Props) {
    const look = JOB_STATUSES[status]

    return (
        <Badge variant={look.variant}>
            <Icon name={look.icon} />
            {look.label}
        </Badge>
    )
}

/** Its status as an icon alone, named for screen readers: a list's row. */
export function JobStatusIcon({ status }: Props) {
    const look = JOB_STATUSES[status]

    return <Icon name={look.icon} size={14} aria-label={look.label} className={cn('shrink-0', look.tone)} />
}
