import { BaseEdge, useInternalNode, type Edge, type EdgeProps, type InternalNode } from '@xyflow/react'
import type { Constellation } from '@quarry/shared/domain'
import { getEdgePath, getHorizontalSides, getVerticalSides, type Box } from '@/components/Graph/edges'
import type { NodeDriver } from './ObjectNode'

export type EdgeDriver = Edge<{ type: Constellation['edgeType'] }, 'relationship'>

// The icon is at the top of its node, and an edge stops just short of it.
const ICON_CENTER = 28
const ICON_GAP    = 4
const ICON_RADIUS = ICON_CENTER + ICON_GAP

// How far a group's stacked layers stick out to the right.
const GROUP_LAYERS = 12



export function RelationshipEdge(props: EdgeProps<EdgeDriver>) {

    const { id, source, target, label, selected, markerEnd, data } = props

    const sourceNode = useInternalNode<NodeDriver>(source)
    const targetNode = useInternalNode<NodeDriver>(target)

    if (!data || !sourceNode?.measured.width || !targetNode?.measured.width)
        return null

    if (sourceNode.style?.opacity === 0 || targetNode.style?.opacity === 0)
        return null

    const a = getBox(sourceNode)
    const b = getBox(targetNode)

    const dx = Math.abs(b.center.x - a.center.x)
    const dy = Math.abs(b.center.y - a.center.y)

    if (source !== target && Math.hypot(dx, dy) < 2 * ICON_RADIUS)
        return null

    const sides = dx > dy ? getHorizontalSides(a, b) : getVerticalSides(a, b)

    let [path, labelX, labelY] = getEdgePath(data.type, a, b, sides)

    if (source === target) {
        const { x, y } = a.center

        path   = `M${x - 26} ${y - 23} c-68 -90 120 -90 52 0`
        labelX = x
        labelY = y - 90
    }

    return (
        <BaseEdge
            id={id}
            path={path}
            markerEnd={markerEnd}
            label={label}
            labelX={labelX}
            labelY={labelY}
            labelStyle={{
                fill:     'var(--muted-foreground)',
                fontSize: 11,
            }}
            labelBgStyle={{ fill: 'var(--surface-board)' }}
            style={{
                stroke:      selected ? 'var(--primary)' : 'var(--muted-foreground)',
                strokeWidth: selected ? 2 : 1.25,
            }}
        />
    )
}



function getBox(node: InternalNode<NodeDriver>): Box {

    const { x, y } = node.internals.positionAbsolute
    const { width = 0, height = 0 } = node.measured

    const center = {
        x: x + width / 2,
        y: y + ICON_CENTER,
    }

    return {
        center,
        left:   center.x - ICON_RADIUS,
        right:  center.x + ICON_RADIUS + (node.data.count ? GROUP_LAYERS : 0),
        top:    center.y - ICON_RADIUS,
        // The name is under the icon, and would cover the arrow.
        bottom: y + height + ICON_GAP,
    }
}
