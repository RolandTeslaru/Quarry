import dagre from '@dagrejs/dagre'
import { Graph } from '@quarry/shared/domain'
import type { IconName } from '@quarry/standard-ui/icons'

type Position  = Graph.Node['position']
type Positions = Record<Graph.Node.Rid, Position>
type Direction = 'LR' | 'TB'

export type Layout = 'left-to-right' | 'top-to-bottom' | 'cluster' | 'radial' | 'grid'

export interface LayoutNode extends Graph.Node {
    size: Graph.Document.Size
    /** What the cluster layout puts together. */
    type: string
}

interface Definition {
    label:   string
    icon:    IconName
    /** How nodes of different widths line up in a column. */
    align:   'left' | 'center'
    /** The nodes' centers. Only the radial layout goes around a node: the most linked one, unless `root` is given. */
    arrange: (nodes: LayoutNode[], edges: Graph.Edge[], root?: Graph.Node.Rid) => Positions
}

interface Block {
    positions: Position[]
    /** From the first node's position to the last's. */
    size:      Position
}

const CLUSTER_GAP = 160

// A hierarchy's rank stays one line until it's longer than both.
const MIN_LINE_NODES  = 8
const MIN_LINE_LENGTH = 928

// Which way the ranks follow each other, and which way a rank's own nodes run.
const AXES = {
    LR: {
        rank: 'x',
        line: 'y',
    },
    TB: {
        rank: 'y',
        line: 'x',
    },
} as const



export const LAYOUTS: Record<Layout, Definition> = {
    'left-to-right': {
        label:   'Hierarchy, left to right',
        icon:    'layout-linear',
        align:   'left',
        arrange: (nodes, edges) => arrangeHierarchy(nodes, edges, 'LR'),
    },
    'top-to-bottom': {
        label:   'Hierarchy, top to bottom',
        icon:    'layout-hierarchy',
        align:   'center',
        arrange: (nodes, edges) => arrangeHierarchy(nodes, edges, 'TB'),
    },
    'cluster': {
        label:   'Cluster by type',
        icon:    'layout-group-by',
        align:   'left',
        arrange: arrangeClusters,
    },
    'radial': {
        label:   'Radial',
        icon:    'layout-balloon',
        align:   'center',
        arrange: arrangeRadial,
    },
    'grid': {
        label:   'Grid',
        icon:    'layout-grid',
        align:   'left',
        arrange: arrangeGrid,
    },
}



// With several nodes selected, only those move, and they stay where they were as a whole.
export function arrange(
    layout:   Layout,
    nodes:    LayoutNode[],
    edges:    Graph.Edge[],
    selected: Set<Graph.Node.Rid>,
): Positions {

    const isPartial = selected.size > 1

    const moving = nodes.filter(node => !isPartial || selected.has(node.rid))
    const rids   = new Set(moving.map(node => node.rid))
    const links  = edges.filter(edge => rids.has(edge.sourceRid) && rids.has(edge.targetRid))

    // One selected node is what the radial layout goes around.
    const [root] = isPartial ? [] : selected

    const { arrange, align } = LAYOUTS[layout]
    const positions          = getCorners(moving, arrange(moving, links, root), align)

    const from = getMiddle(moving.map(node => node.position))
    const to   = getMiddle(Object.values(positions))

    for (const position of Object.values(positions)) {
        position.x += from.x - to.x
        position.y += from.y - to.y
    }

    return positions
}



// Top left corners. Aligned left, nodes centered on the same x share an edge, set by the widest.
function getCorners(nodes: LayoutNode[], centers: Positions, align: Definition['align']): Positions {

    const widths: Record<number, number> = {}

    for (const { rid, size } of nodes) {
        const { x } = centers[rid]

        widths[x] = Math.max(widths[x] ?? 0, size.width)
    }

    const positions: Positions = {}

    for (const { rid, size } of nodes) {
        const { x, y } = centers[rid]
        const width    = align === 'left' ? widths[x] : size.width

        positions[rid] = {
            x: x - width / 2,
            y: y - size.height / 2,
        }
    }

    return positions
}



function getMiddle(positions: Position[]): Position {

    const xs = positions.map(position => position.x)
    const ys = positions.map(position => position.y)

    return {
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        y: (Math.min(...ys) + Math.max(...ys)) / 2,
    }
}



// From one node to the next, side by side, with room for the largest.
function getStep(nodes: LayoutNode[]): Position {
    return {
        x: Math.max(...nodes.map(node => node.size.width)) + Graph.Document.ROW_GAP,
        y: Math.max(...nodes.map(node => node.size.height)) + Graph.Document.ROW_GAP,
    }
}



// A short line, or a roughly square block filled line by line from the origin.
export function getRankBlock(count: number, step: Position, direction: Direction = 'LR'): Block {

    const { line } = AXES[direction]
    const minLine  = Math.max(MIN_LINE_NODES, Math.floor(MIN_LINE_LENGTH / step[line]))

    return getBlock(count, step, direction, minLine)
}



function getBlock(count: number, step: Position, direction: Direction = 'LR', minLine = 1): Block {

    const { rank, line } = AXES[direction]

    const squareLine = Math.ceil(Math.sqrt(count * step[rank] / step[line]))
    const lines      = Math.ceil(count / Math.max(minLine, squareLine))

    const positions: Position[] = []

    for (let index = 0; index < count; index++) {
        const position = {
            x: 0,
            y: 0,
        }

        position[rank] = (index % lines) * step[rank]
        position[line] = Math.floor(index / lines) * step[line]

        positions.push(position)
    }

    const size = {
        x: 0,
        y: 0,
    }

    size[rank] = (lines - 1) * step[rank]
    size[line] = (Math.ceil(count / lines) - 1) * step[line]

    return {
        positions,
        size,
    }
}



function arrangeGrid(nodes: LayoutNode[]): Positions {

    const block = getBlock(nodes.length, getStep(nodes))
    const positions: Positions = {}

    for (const [index, node] of nodes.entries())
        positions[node.rid] = block.positions[index]

    return positions
}



// A block per type, the largest first, in rows about as wide as the whole is tall.
function arrangeClusters(nodes: LayoutNode[]): Positions {

    const step = getStep(nodes)
    const byType: Record<string, LayoutNode[]> = {}

    for (const node of nodes) {
        byType[node.type] ??= []
        byType[node.type].push(node)
    }

    const clusters = Object.values(byType)
        .sort((a, b) => b.length - a.length)
        .map(members => ({
            members,
            block: getBlock(members.length, step),
        }))

    let area = 0

    for (const { block } of clusters)
        area += (block.size.x + step.x + CLUSTER_GAP) * (block.size.y + step.y + CLUSTER_GAP)

    const width = Math.sqrt(area)

    const positions: Positions = {}
    let left   = 0
    let top    = 0
    let height = 0

    for (const { members, block } of clusters) {
        if (left > 0 && left + block.size.x > width) {
            left   = 0
            top   += height + step.y + CLUSTER_GAP
            height = 0
        }

        for (const [index, node] of members.entries()) {
            const { x, y } = block.positions[index]

            positions[node.rid] = {
                x: left + x,
                y: top + y,
            }
        }

        left  += block.size.x + step.x + CLUSTER_GAP
        height = Math.max(height, block.size.y)
    }

    return positions
}



// The root, what's linked to it around it, what's linked to those around them.
function arrangeRadial(nodes: LayoutNode[], edges: Graph.Edge[], root?: Graph.Node.Rid): Positions {

    const spacing = getStep(nodes).x
    const neighbors: Record<Graph.Node.Rid, Graph.Node.Rid[]> = {}

    for (const node of nodes)
        neighbors[node.rid] = []

    for (const { sourceRid, targetRid } of edges) {
        neighbors[sourceRid].push(targetRid)
        neighbors[targetRid].push(sourceRid)
    }

    const [mostLinked] = nodes
        .map(node => node.rid)
        .sort((a, b) => neighbors[b].length - neighbors[a].length)

    const center    = root ?? mostLinked
    const remaining = new Set(nodes.map(node => node.rid))

    const positions: Positions = {
        [center]: {
            x: 0,
            y: 0,
        },
    }

    remaining.delete(center)

    let level  = [center]
    let radius = 0

    while (remaining.size) {
        const linked = new Set(level.flatMap(rid => neighbors[rid]).filter(rid => remaining.has(rid)))

        // Nothing left leads back to the center, so the rest goes around the outside.
        level = linked.size ? [...linked] : [...remaining]

        const rings = getRings(level.length, radius + Graph.Document.COLUMN_GAP, spacing)

        // The level is in its parents' order around the center, so each node lands near its parent.
        for (const [index, rid] of level.entries()) {
            positions[rid] = rings.positions[index]
            remaining.delete(rid)
        }

        radius = rings.radius
    }

    return positions
}



// As many rings as `count` needs, `spacing` apart, outside `radius`. Their positions are in order around the center.
function getRings(count: number, radius: number, spacing: number) {

    const places: { angle: number; radius: number }[] = []

    while (places.length < count) {
        radius += spacing

        const capacity = Math.floor(2 * Math.PI * radius / spacing)
        const size     = Math.min(capacity, count - places.length)

        for (let index = 0; index < size; index++) {
            places.push({
                angle: 2 * Math.PI * (index + 0.5) / size,
                radius,
            })
        }
    }

    const positions = places
        .sort((a, b) => a.angle - b.angle)
        .map(place => ({
            x: place.radius * Math.cos(place.angle),
            y: place.radius * Math.sin(place.angle),
        }))

    return {
        positions,
        radius,
    }
}



function arrangeHierarchy(nodes: LayoutNode[], edges: Graph.Edge[], direction: Direction): Positions {

    const graph = new dagre.graphlib.Graph()

    graph.setGraph({
        rankdir: direction,
        ranksep: Graph.Document.COLUMN_GAP,
        nodesep: Graph.Document.ROW_GAP,
    })
    graph.setDefaultEdgeLabel(() => ({}))

    for (const node of nodes)
        graph.setNode(node.rid, { ...node.size })

    for (const edge of edges)
        graph.setEdge(edge.sourceRid, edge.targetRid)

    dagre.layout(graph)

    const positions: Positions = {}

    for (const node of nodes) {
        const { x, y } = graph.node(node.rid)

        positions[node.rid] = {
            x,
            y,
        }
    }

    return wrapRanks(positions, getStep(nodes), direction)
}



// Dagre puts a whole rank on one line. Once one is too long, its nodes become a block, in the same order.
function wrapRanks(positions: Positions, step: Position, direction: Direction): Positions {

    const { rank, line } = AXES[direction]

    const ranks  = getRanks(positions, direction)
    const blocks = ranks.map(rids => getRankBlock(rids.length, step, direction))

    if (blocks.every(block => block.size[rank] === 0))
        return positions

    const length = Math.max(...blocks.map(block => block.size[line]))

    const wrapped: Positions = {}
    let start = 0

    for (const [index, rids] of ranks.entries()) {
        const { positions, size } = blocks[index]

        // Short ranks spread out beside the longest block.
        const spread = (length + step[line]) / rids.length

        for (const [place, rid] of rids.entries()) {
            const position = { ...positions[place] }

            position[rank] += start
            position[line] += (length - size[line]) / 2

            if (size[rank] === 0)
                position[line] = (place + 0.5) * spread - step[line] / 2

            wrapped[rid] = position
        }

        start += size[rank] + step[rank] - Graph.Document.ROW_GAP + Graph.Document.COLUMN_GAP
    }

    return wrapped
}



// Dagre centres a rank's nodes on one line.
function getRanks(positions: Positions, direction: Direction): Graph.Node.Rid[][] {

    const { rank, line } = AXES[direction]
    const ranks: Record<number, Graph.Node.Rid[]> = {}

    for (const rid of Object.keys(positions) as Graph.Node.Rid[]) {
        const start = positions[rid][rank]

        ranks[start] ??= []
        ranks[start].push(rid)
    }

    for (const rids of Object.values(ranks))
        rids.sort((a, b) => positions[a][line] - positions[b][line])

    return Object.values(ranks).sort((a, b) => positions[a[0]][rank] - positions[b[0]][rank])
}
