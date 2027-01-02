import { getBezierPath, getSmoothStepPath, getStraightPath, MarkerType, Position, type EdgeMarker } from '@xyflow/react'
import type { Graph } from '@quarry/shared/domain'
import type { IconName } from '@quarry/standard-ui/icons'

type Point = Graph.Node['position']
type Sides = [source: Position, target: Position]

// Where a node's edges start and end: on this border, aimed at its center.
export interface Box {
    center: Point
    left:   number
    right:  number
    top:    number
    bottom: number
}

const CORNER_RADIUS = 40

export const EDGE_TYPES: Record<Graph.Edge.Type, { label: string; icon: IconName }> = {
    'straight': {
        label: 'Straight',
        icon:  'slash',
    },
    'bezier': {
        label: 'Curved',
        icon:  'curved-range-chart',
    },
    'smooth-step': {
        label: 'Right-angled',
        icon:  'step-chart',
    },
}

export const ARROWS: Record<Graph.Edge.Arrows, string> = {
    filled: 'Filled',
    open:   'Open',
    none:   'None',
}



export function getArrow(arrows: Graph.Edge.Arrows, style: Omit<EdgeMarker, 'type'>): EdgeMarker | undefined {

    if (arrows === 'none')
        return undefined

    return {
        ...style,
        type: arrows === 'open' ? MarkerType.Arrow : MarkerType.ArrowClosed,
    }
}



// An edge's path and where its label goes. `sides` are the ones a curved or right-angled edge leaves and enters by.
export function getEdgePath(type: Graph.Edge.Type, source: Box, target: Box, sides: Sides) {

    if (type === 'straight') {
        const start = getBorderPoint(source, target.center)
        const end   = getBorderPoint(target, source.center)

        return getStraightPath({
            sourceX: start.x,
            sourceY: start.y,
            targetX: end.x,
            targetY: end.y,
        })
    }

    const [sourcePosition, targetPosition] = sides

    const start = getSidePoint(source, sourcePosition)
    const end   = getSidePoint(target, targetPosition)

    const ends = {
        sourceX: start.x,
        sourceY: start.y,
        sourcePosition,
        targetX: end.x,
        targetY: end.y,
        targetPosition,
    }

    if (type === 'bezier')
        return getBezierPath(ends)

    return getSmoothStepPath({
        ...ends,
        borderRadius: CORNER_RADIUS,
    })
}



export function getHorizontalSides(source: Box, target: Box): Sides {
    return target.center.x > source.center.x
        ? [Position.Right, Position.Left]
        : [Position.Left, Position.Right]
}



export function getVerticalSides(source: Box, target: Box): Sides {
    return target.center.y > source.center.y
        ? [Position.Bottom, Position.Top]
        : [Position.Top, Position.Bottom]
}



function getSidePoint(box: Box, side: Position): Point {

    const { center, left, right, top, bottom } = box

    switch (side) {
        case Position.Left:
            return {
                x: left,
                y: center.y,
            }

        case Position.Right:
            return {
                x: right,
                y: center.y,
            }

        case Position.Top:
            return {
                x: center.x,
                y: top,
            }

        case Position.Bottom:
            return {
                x: center.x,
                y: bottom,
            }
    }
}



// Where the line from the box's center to `point` crosses its border.
function getBorderPoint(box: Box, point: Point): Point {

    const { center, left, right, top, bottom } = box

    const dx = point.x - center.x
    const dy = point.y - center.y

    const toSide = Math.abs(dx > 0 ? right - center.x : left - center.x) / Math.abs(dx)
    const toEnd  = Math.abs(dy > 0 ? bottom - center.y : top - center.y) / Math.abs(dy)
    const scale  = Math.min(toSide, toEnd)

    return {
        x: center.x + dx * scale,
        y: center.y + dy * scale,
    }
}
