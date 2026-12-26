import { BaseEdge, useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react'
import { getEdgePath, getHorizontalSides, getVerticalSides, type Box } from '@/components/Graph/edges'
import type { LineageEdgeDriver } from './drivers'
import type { NodeDriver } from './Node'

export function LineageEdge({ id, source, target, markerEnd, style, data }: EdgeProps<LineageEdgeDriver>) {
    const sourceNode = useInternalNode<NodeDriver>(source)
    const targetNode = useInternalNode<NodeDriver>(target)

    // Not measured yet: nothing to draw from.
    if (!data || !sourceNode?.measured.width || !targetNode?.measured.width)
        return null

    const a = getBox(sourceNode)
    const b = getBox(targetNode)

    // Nodes are wide and flat, so an edge goes side to side unless one is above the other.
    const isAbove = a.left < b.right && b.left < a.right
    const sides = isAbove ? getVerticalSides(a, b) : getHorizontalSides(a, b)

    const [path] = getEdgePath(data.type, a, b, sides)

    return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />
}

export function getBox(node: InternalNode<NodeDriver>): Box {
    const { x, y } = node.internals.positionAbsolute
    const { width = 0, height = 0 } = node.measured

    return {
        center: {
            x: x + width / 2,
            y: y + height / 2,
        },
        left:   x,
        right:  x + width,
        top:    y,
        bottom: y + height,
    }
}
