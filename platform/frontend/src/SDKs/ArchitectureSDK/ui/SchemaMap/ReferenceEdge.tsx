import { memo } from 'react'
import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from '@xyflow/react'

// Dots move at about this many pixels a second, whatever the line's length, and never faster than a lap a second.
const DOT_SPEED = 120
const MIN_DURATION = 1

const DOT_RADIUS = 3

export type ReferenceEdgeDriver = Edge<ReferenceEdgeData, 'reference'>

export interface ReferenceEdgeData extends Record<string, unknown> {
    /** A dot runs along the line, from the column holding the reference to the column it points at. */
    isMoving: boolean
}

/** A reference's line, with a dot running along it towards the table it points at. */
export const ReferenceEdge = memo(function ReferenceEdge(props: EdgeProps<ReferenceEdgeDriver>) {
    const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd, data } = props

    const [path] = getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
    })

    const distance = Math.hypot(targetX - sourceX, targetY - sourceY)
    const duration = Math.max(MIN_DURATION, distance / DOT_SPEED)

    return (
        <>
            <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />

            {data?.isMoving && (
                <circle r={DOT_RADIUS} fill={style?.stroke} opacity={style?.opacity}>
                    <animateMotion dur={`${duration}s`} repeatCount='indefinite' path={path} />
                </circle>
            )}
        </>
    )
})
