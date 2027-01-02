import type { ReactNode } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { LazyTooltip } from '@quarry/standard-ui/foundations/LazyTooltip'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Icon } from '@quarry/standard-ui/icons'

interface StatusLook {
    label: string
    icon:  ReactNode
}

// Their own size and colour: a menu sets both on icons that don't insist.
export const OBJECT_TYPE_STATUSES: Record<Ontology.ObjectType.Status, StatusLook> = {
    'setup-failed': {
        label: 'Setup failed',
        icon:  <Icon name='error' filled className='size-3.5 text-destructive!' />,
    },
    'indexing-failed': {
        label: 'Indexing failed',
        icon:  <Icon name='error' filled className='size-3.5 text-destructive!' />,
    },
    'not-indexed': {
        label: 'Not indexed',
        icon:  <Icon name='time' className='size-3.5 text-muted-foreground' />,
    },
    'initializing': {
        label: 'Initializing',
        icon:  <Spinner className='size-3.5' />,
    },
    'indexing': {
        label: 'Indexing',
        icon:  <Spinner className='size-3.5' />,
    },
    'indexed': {
        label: 'Indexed',
        icon:  <Icon name='tick-circle' filled className='size-3.5 text-emerald-600!' />,
    },
}

interface Props {
    status: Ontology.ObjectType.Status
}



export function ObjectTypeStatus({ status }: Props) {
    const { label, icon } = OBJECT_TYPE_STATUSES[status]

    return (
        <LazyTooltip content={label}>
            <span className='inline-flex align-middle' role='img' aria-label={label}>{icon}</span>
        </LazyTooltip>
    )
}
