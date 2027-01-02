import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Ontology } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { number } from '@/utils/format'
import { DEFAULT_OBJECT_TYPE_UI, ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'

type Data = {
    objectRid: Ontology.Object.Rid
    type?:     Ontology.ObjectType.Meta
    title?:    string
    /** How many objects a group holds. */
    count?:    number

    showNames: boolean
    showTypes: boolean
}

export type NodeDriver = Node<Data, 'object'>

// Tells a group's stacked layers apart.
const LAYER_EDGE = 'outline-2 outline-solid outline-(--surface-board)'

const HANDLE = 'size-0! min-h-0! min-w-0! border-0! opacity-0'



export const ObjectNode = memo(function ObjectNode({ data, selected }: NodeProps<NodeDriver>) {

    const { objectRid, type, title, count, showNames, showTypes } = data

    const ui   = type?.ui ?? DEFAULT_OBJECT_TYPE_UI
    const name = count ? type?.name : title ?? Ontology.Object.getPrimaryKey(objectRid)

    // A group's name is its type's already.
    const showsType = showTypes && type && !(count && showNames)

    return (
        <div title={name} className='relative flex w-40 flex-col items-center gap-1.5'>
            <Handle type='target' position={Position.Left} className={HANDLE} />
            <div className={cn('relative', count && 'mb-3')}>
                {count && (
                    <>
                        <ObjectInstanceIcon ui={ui} size={56} className='absolute top-3 left-3' />
                        <ObjectInstanceIcon ui={ui} size={56} className={cn('absolute top-1.5 left-1.5', LAYER_EDGE)} />
                    </>
                )}
                <ObjectInstanceIcon
                    ui={ui}
                    size={56}
                    className={cn('relative', count && LAYER_EDGE, selected && 'ring-4 ring-primary/20')}
                />
                {count && (
                    <span className='surface absolute -top-2 -right-3 rounded-full border px-1.5 text-xs font-medium tabular-nums'>
                        {number(count)}
                    </span>
                )}
            </div>
            {showNames && (
                <div
                    className={cn(
                        'surface-board max-w-full truncate px-1 text-xs font-medium',
                        selected && 'text-primary',
                    )}
                >
                    {name}
                </div>
            )}
            {showsType && (
                <div className={cn('surface-board max-w-full truncate px-1 type-secondary', showNames && '-mt-1.5')}>
                    {type.name}
                </div>
            )}
            {/* The box React Flow draws around nodes selected by dragging. */}
            {selected && (
                <div className='pointer-events-none absolute -inset-2 rounded-lg border border-primary/30 bg-primary/8' />
            )}
            <Handle type='source' position={Position.Right} className={HANDLE} />
        </div>
    )
})
