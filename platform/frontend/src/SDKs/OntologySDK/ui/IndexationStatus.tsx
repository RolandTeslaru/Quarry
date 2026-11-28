import { useEffect, type ReactNode } from 'react'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Tooltip } from '@quarry/standard-ui/foundations/Tooltip'
import { Icon } from '@quarry/standard-ui/icons'
import type { Holocron, Ontology } from '@quarry/shared/domain'
import { ago } from '@/utils/format'
import { OntologySDK } from '../sdk'

interface Props {
    objectTypeRid: Ontology.ObjectType.Rid
}

/**
 * Whether its index is being built, as an icon, its meaning in a tooltip: a spinner while a run of its pipeline is
 * going — one at a time per object type — a tick once the last one succeeded, an error once it failed or was
 * canceled. Nothing before its first run. Holocron's pipeline status, live while it's on screen.
 */
export function IndexationStatus({ objectTypeRid }: Props) {
    const [, [request]] = OntologySDK.useWith(() => null, query => [query.indexation(objectTypeRid)])

    useEffect(() => OntologySDK.actions.objectType.followIndexation(objectTypeRid), [objectTypeRid])

    const pipeline = request.data

    if (!pipeline || pipeline.status === 'idle')
        return null

    return (
        <Tooltip.Root>
            <Tooltip.Trigger asChild>
                <span className='inline-flex shrink-0' role='status' aria-label={getLabel(pipeline)}>
                    {getIcon(pipeline.status)}
                </span>
            </Tooltip.Trigger>
            <Tooltip.Content side='right'>{getLabel(pipeline)}</Tooltip.Content>
        </Tooltip.Root>
    )
}

function getIcon(status: Exclude<Holocron.Pipeline.Status, 'idle'>): ReactNode {
    if (status === 'indexing')
        return <Spinner className='size-3.5' />

    if (status === 'failed')
        return <Icon name='error' size={14} className='text-destructive' />

    return <Icon name='tick-circle' size={14} className='text-emerald-600' />
}

function getLabel(pipeline: Holocron.Pipeline): string {
    if (pipeline.status === 'indexing')
        return 'Indexing…'

    if (pipeline.status === 'failed')
        return pipeline.error ? `Indexing failed: ${pipeline.error}` : 'Indexing failed'

    return pipeline.indexedAt ? `Indexed ${ago(pipeline.indexedAt)}` : 'Indexed'
}
