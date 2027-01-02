import type { Ontology } from '@quarry/shared/domain'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Icon } from '@quarry/standard-ui/icons'

interface Props {
    status: Ontology.ObjectType.Initialization
}

export function InitializationStatus({ status }: Props) {
    if (status === 'initialized')
        return null

    if (status === 'failed')
        return (
            <span className='flex shrink-0 items-center gap-1 text-xs text-destructive'>
                <Icon name='error' filled size={13} />
                Setup failed
            </span>
        )

    return (
        <span className='flex shrink-0 items-center gap-1 text-xs text-muted-foreground'>
            <Spinner className='size-3' />
            Initializing
        </span>
    )
}
