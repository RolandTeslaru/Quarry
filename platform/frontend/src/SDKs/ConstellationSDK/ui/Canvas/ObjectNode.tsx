import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import type { Ontology } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { DEFAULT_OBJECT_TYPE_UI, ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'

type Data = {
    object: Ontology.Object.Reference
    type?:  Ontology.Wayfinder.Type
    title?: string
}

export type NodeDriver = Node<Data, 'object'>

const HANDLE = 'size-0! min-h-0! min-w-0! border-0! opacity-0'



export const ObjectNode = memo(function ObjectNode({ data, selected }: NodeProps<NodeDriver>) {

    const { object, type, title } = data
    const ui = type?.ui ?? DEFAULT_OBJECT_TYPE_UI

    return (
        <div className='flex w-40 flex-col items-center gap-1.5'>
            <Handle type='target' position={Position.Left} className={HANDLE} />
            <ObjectInstanceIcon
                ui={ui}
                size={56}
                className={cn(selected && 'ring-4 ring-primary/20')}
            />
            <div
                className={cn(
                    'surface-board max-w-full truncate px-1 text-xs font-medium',
                    selected && 'text-primary',
                )}
                title={title ?? object.primaryKey}
            >
                {title ?? object.primaryKey}
            </div>
            <Handle type='source' position={Position.Right} className={HANDLE} />
        </div>
    )
})
