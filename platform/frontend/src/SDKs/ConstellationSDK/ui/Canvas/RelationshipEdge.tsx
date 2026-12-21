import { BaseEdge, useInternalNode, type EdgeProps } from '@xyflow/react'



export function RelationshipEdge({ id, source, target, label, selected, markerEnd }: EdgeProps) {

    const a = useInternalNode(source)
    const b = useInternalNode(target)

    if (!a?.measured.width || !b?.measured.width || a.style?.opacity === 0 || b.style?.opacity === 0)
        return null

    const x = a.internals.positionAbsolute.x + a.measured.width / 2
    const y = a.internals.positionAbsolute.y + 28
    const u = b.internals.positionAbsolute.x + b.measured.width / 2
    const v = b.internals.positionAbsolute.y + 28

    if (source !== target && Math.hypot(u - x, v - y) < 64)
        return null

    const angle = Math.atan2(v - y, u - x)
    const dx    = Math.cos(angle) * 32
    const dy    = Math.sin(angle) * 32

    let path   = `M${x + dx} ${y + dy} L${u - dx} ${v - dy}`
    let labelY = (y + v) / 2

    if (source === target) {
        path = `M${x - 26} ${y - 23} c-68 -90 120 -90 52 0`
        labelY = y - 90
    }

    return (
        <BaseEdge
            id={id}
            path={path}
            markerEnd={markerEnd}
            label={label}
            labelX={(x + u) / 2}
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
