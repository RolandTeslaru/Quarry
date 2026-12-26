import { Graph } from '@quarry/shared/domain'
import { arrange, type Layout, type LayoutNode } from '@/components/Graph/layouts'

type Positions = ReturnType<typeof arrange>

interface Bounds {
    left:   number
    right:  number
    top:    number
    bottom: number
}

// Between the lineage and the object types after it.
const GAP = 2 * Graph.Document.COLUMN_GAP



/**
 * A hierarchy has an order only for lineage: links between object types would scatter them among the datasets. So
 * the linked object types, and what they feed, go after the lineage, around the most linked one.
 */
export function arrangeLineage(
    layout:      Layout,
    nodes:       LayoutNode[],
    lineage:     Graph.Edge[],
    connections: Graph.Edge[],
    selected:    Set<Graph.Node.Rid>,
): Positions {

    const edges       = [...lineage, ...connections]
    const isHierarchy = layout === 'left-to-right' || layout === 'top-to-bottom'

    if (!isHierarchy || !connections.length || selected.size > 1)
        return arrange(layout, nodes, edges, selected)

    const linkedRids = getReachable(lineage, connections.flatMap(edge => [edge.sourceRid, edge.targetRid]), 'downstream')

    const linked = nodes.filter(node => linkedRids.has(node.rid))
    const others = nodes.filter(node => !linkedRids.has(node.rid))

    const linkedPositions = arrange('radial', linked, edges, new Set())

    if (!others.length)
        return linkedPositions

    const otherPositions = arrange(layout, others, lineage, new Set())

    const from = getBounds(linked, linkedPositions)
    const to   = getBounds(others, otherPositions)

    const offset = layout === 'left-to-right'
        ? {
            x: to.right + GAP - from.left,
            y: (to.top + to.bottom - from.top - from.bottom) / 2,
        }
        : {
            x: (to.left + to.right - from.left - from.right) / 2,
            y: to.bottom + GAP - from.top,
        }

    for (const position of Object.values(linkedPositions)) {
        position.x += offset.x
        position.y += offset.y
    }

    return {
        ...otherPositions,
        ...linkedPositions,
    }
}



// `starts`, and every node they can be reached from (upstream), or can reach (downstream).
export function getReachable<Rid extends Graph.Node.Rid>(
    edges:     { sourceRid: Rid; targetRid: Rid }[],
    starts:    Rid[],
    direction: 'upstream' | 'downstream',
): Set<Rid> {

    const next: Record<string, Rid[]> = {}

    for (const { sourceRid, targetRid } of edges) {
        const [from, to] = direction === 'upstream' ? [targetRid, sourceRid] : [sourceRid, targetRid]

        next[from] ??= []
        next[from].push(to)
    }

    const reached = new Set(starts)

    // A Set can grow while it's gone through.
    for (const rid of reached)
        for (const neighbour of next[rid] ?? [])
            reached.add(neighbour)

    return reached
}



function getBounds(nodes: LayoutNode[], positions: Positions): Bounds {

    const bounds: Bounds = {
        left:   Infinity,
        right:  -Infinity,
        top:    Infinity,
        bottom: -Infinity,
    }

    for (const { rid, size } of nodes) {
        const { x, y } = positions[rid]

        bounds.left   = Math.min(bounds.left, x)
        bounds.right  = Math.max(bounds.right, x + size.width)
        bounds.top    = Math.min(bounds.top, y)
        bounds.bottom = Math.max(bounds.bottom, y + size.height)
    }

    return bounds
}
