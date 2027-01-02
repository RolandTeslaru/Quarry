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



function useIndexation(objectTypeRid: Ontology.ObjectType.Rid) {

    const [, [request]] = OntologySDK.useWith(() => null, query => [query.objectType.getIndexation(objectTypeRid)])

    useEffect(() => OntologySDK.actions.objectType.followIndexation([objectTypeRid]), [objectTypeRid])

    return request.data
}



export function IndexationNotice({ objectTypeRid }: Props) {

    const pipeline = useIndexation(objectTypeRid)

    if (!pipeline || pipeline.status === 'idle')
        return null

    if (pipeline.status === 'indexed' && pipeline.liveVersion === pipeline.latestVersion)
        return null

    let message = 'Waiting for reindexing.'

    if (pipeline.status === 'indexing')
        message = 'Indexing in progress.'
    else if (pipeline.status === 'failed')
        message = 'Indexing failed.'

    return (
        <div role='status' className='flex items-center gap-2 type-secondary'>
            {pipeline.status === 'indexed' ? <Icon name='time' size={14} /> : getIcon(pipeline.status)}
            <span>{message} Results may be out of date.</span>
        </div>
    )
}



export function IndexationStatus({ objectTypeRid }: Props) {

    const pipeline = useIndexation(objectTypeRid)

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
        return <Icon name='error' filled size={14} className='text-destructive' />

    return <Icon name='tick-circle' filled size={14} className='text-emerald-600' />
}



function getLabel(pipeline: Holocron.Pipeline): string {
    if (pipeline.status === 'indexing')
        return 'Indexing…'

    if (pipeline.status === 'failed')
        return pipeline.error ? `Indexing failed: ${pipeline.error}` : 'Indexing failed'

    return pipeline.indexedAt ? `Indexed ${ago(pipeline.indexedAt)}` : 'Indexed'
}
