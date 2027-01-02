import { useState } from 'react'
import { BaseEdge, EdgeLabelRenderer, useInternalNode, type EdgeProps } from '@xyflow/react'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { getEdgePath, getHorizontalSides, type Box } from '@/components/Graph/edges'
import { ResourceLink } from '@/components/ResourceLink'
import { number } from '@/utils/format'
import type { ConnectionEdgeDriver } from './drivers'
import { getBox } from './LineageEdge'
import type { NodeDriver } from './Node'

// How far a line from an object type to itself rises over it, and how wide it is.
const LOOP_HEIGHT = 44
const LOOP_WIDTH  = 56



/** The link types between two object types: one line, with how many there are. Choosing it lists them. */
export function ConnectionEdge({ id, source, target, data }: EdgeProps<ConnectionEdgeDriver>) {

    const sourceNode = useInternalNode<NodeDriver>(source)
    const targetNode = useInternalNode<NodeDriver>(target)

    const [open, setOpen] = useState(false)

    // Not measured yet: nothing to draw from.
    if (!data || !sourceNode?.measured.width || !targetNode?.measured.width)
        return null

    const { linkTypes, countClassName } = data

    const a = getBox(sourceNode)
    const b = getBox(targetNode)

    const [path, x, y] = source === target
        ? getLoopPath(a)
        : getEdgePath('straight', a, b, getHorizontalSides(a, b))

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <g data-connection={id} className='cursor-pointer' onClick={() => setOpen(true)}>
                <BaseEdge
                    id={id}
                    path={path}
                    style={{
                        stroke:      open ? 'var(--primary)' : 'var(--foreground)',
                        strokeWidth: open ? 2.5 : 1.75,
                    }}
                />
            </g>
            <EdgeLabelRenderer>
                <Popover.Trigger
                    data-connection={id}
                    aria-label={`Link types between ${sourceNode.data.resource.name} and ${targetNode.data.resource.name}`}
                    className={cn(
                        `nodrag nopan surface pointer-events-auto absolute flex items-center gap-1 rounded-full border px-1.5
                        text-xs font-medium tabular-nums hover:bg-muted data-[state=open]:border-primary`,
                        countClassName,
                    )}
                    style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
                >
                    <Icon name='link' size={12} classic className='text-muted-foreground' />
                    {number(linkTypes.length)}
                </Popover.Trigger>
            </EdgeLabelRenderer>
            <Popover.Content className='max-w-96 bg-popover p-0'>
                <ul className='flex max-h-80 flex-col gap-2 overflow-y-auto p-3 text-sm'>
                    {linkTypes.map(linkType => (
                        <li key={linkType.rid}>
                            <ResourceLink resource={linkType} />
                        </li>
                    ))}
                </ul>
            </Popover.Content>
        </Popover.Root>
    )
}



function getLoopPath({ center, top }: Box): [path: string, labelX: number, labelY: number] {

    const left  = center.x - LOOP_WIDTH / 2
    const right = center.x + LOOP_WIDTH / 2
    const peak  = top - LOOP_HEIGHT

    return [
        `M${left} ${top} C${left} ${peak} ${right} ${peak} ${right} ${top}`,
        center.x,
        // Where a curve with both handles at `peak` is highest.
        top - LOOP_HEIGHT * 0.75,
    ]
}
