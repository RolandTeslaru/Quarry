import { memo } from 'react'
import { useReactFlow, type Node, type NodeProps } from '@xyflow/react'
import type { Ontology } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { TypeIcon } from '@/SDKs/OntologySDK/ui/TypeIcon'

type Data = {
    object:     Ontology.Object.Reference
    objectType: Ontology.ObjectType.Meta | undefined
    loading:    boolean
}

export type NodeDriver = Node<Data, 'object'>



export const ObjectNode = memo(function ObjectNode({ id, data, selected }: NodeProps<NodeDriver>) {

    const flow = useReactFlow<NodeDriver>()

    const { object, objectType, loading } = data

    if (loading)
        return <Skeleton className='h-[46px] w-50 rounded-lg' />

    return (
        <div
            className={cn(
                'flex h-[46px] w-50 items-center gap-2 rounded-lg border bg-card px-2 text-card-foreground shadow-sm',
                selected && 'border-primary ring-2 ring-primary/20',
            )}
        >
            {objectType && <TypeIcon ui={objectType.ui} size={30} />}

            <div className='min-w-0 flex-1'>
                <p className='truncate text-sm font-semibold' title={object.primaryKey}>
                    {object.primaryKey}
                </p>
                <p className='truncate text-xs text-muted-foreground' title={object.objectTypeRid}>
                    {objectType?.name ?? 'Object type unavailable'}
                </p>
            </div>

            {selected && (
                <Button
                    variant='minimal'
                    icon='cross'
                    className='nodrag'
                    aria-label='Remove from canvas'
                    onClick={() => void flow.deleteElements({ nodes: [{ id }] })}
                />
            )}
        </div>
    )
})
