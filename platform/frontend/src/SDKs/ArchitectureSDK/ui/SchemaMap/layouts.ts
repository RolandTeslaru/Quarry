import dagre from '@dagrejs/dagre'
import type { XYPosition } from '@xyflow/react'
import type { IconName } from '@quarry/standard-ui/icons'
import { Architecture } from '@quarry/shared/domain'
import { DOMAIN_ROWS, getSchemaLook, SCHEMAS } from './schemas'
import type { Spacing } from './spacing'

import SchemaMap = Architecture.SchemaMap

export type SchemaMapLayout = 'left-to-right' | 'top-to-bottom' | 'by-schema' | 'by-domain'

type Positions = Record<SchemaMap.TableName, XYPosition>

// A table node's size, which the node itself draws to: placing needs no measuring.
export const TABLE_WIDTH = 260
export const HEADER_HEIGHT = 32
export const ROW_HEIGHT = 22

// The gaps at spacing 1; the toolbar's horizontal and vertical spacing multiply them.
const COLUMN_GAP = 80
const TABLE_GAP = 32
const BLOCK_GAP = 200
const RANK_GAP = COLUMN_GAP * 2

interface Gaps {
    column:    number
    table:     number
    blockLeft: number
    blockTop:  number
}

const getGaps = (spacing: Spacing): Gaps => ({
    column:    COLUMN_GAP * spacing.horizontal,
    table:     TABLE_GAP * spacing.vertical,
    blockLeft: BLOCK_GAP * spacing.horizontal,
    blockTop:  BLOCK_GAP * spacing.vertical,
})

export const getTableHeight = (table: SchemaMap.Table) => HEADER_HEIGHT + table.columns.length * ROW_HEIGHT

export interface LayoutDefinition {
    label:   string
    icon:    IconName
    arrange: (tables: SchemaMap.Table[], references: SchemaMap.Reference[], spacing: Spacing) => Positions
}

export const LAYOUTS: Record<SchemaMapLayout, LayoutDefinition> = {
    'left-to-right': {
        label:   'Referenced tables on the left',
        icon:    'layout-linear',
        arrange: (tables, references, spacing) => arrangeByReferences(tables, references, 'LR', spacing),
    },
    'top-to-bottom': {
        label:   'Referenced tables on top',
        icon:    'layout-hierarchy',
        arrange: (tables, references, spacing) => arrangeByReferences(tables, references, 'TB', spacing),
    },
    'by-schema': {
        label:   'A column per schema',
        icon:    'layout-three-columns',
        arrange: (tables, _references, spacing) => {
            const origin = {
                x: 0,
                y: 0,
            }

            return arrangeBlock(groupBySchema(tables), origin, getGaps(spacing)).positions
        },
    },
    'by-domain': {
        label:   'Grouped by part of Quarry',
        icon:    'layout-group-by',
        arrange: (tables, _references, spacing) => arrangeByDomain(tables, getGaps(spacing)),
    },
}

/** Dagre's ranks: a referenced table comes before what references it, so lines mostly run one way. */
function arrangeByReferences(
    tables:     SchemaMap.Table[],
    references: SchemaMap.Reference[],
    rankdir:    'LR' | 'TB',
    spacing:    Spacing,
): Positions {
    const graph = new dagre.graphlib.Graph()

    // Ranks run along the layout's direction, tables side by side across it.
    const isLeftToRight = rankdir === 'LR'
    const rankSpacing = isLeftToRight ? spacing.horizontal : spacing.vertical
    const tableSpacing = isLeftToRight ? spacing.vertical : spacing.horizontal

    graph.setGraph({
        rankdir,
        ranksep: RANK_GAP * rankSpacing,
        nodesep: TABLE_GAP * tableSpacing,
    })
    graph.setDefaultEdgeLabel(() => ({}))

    for (const table of tables) {
        graph.setNode(table.name, {
            width:  TABLE_WIDTH,
            height: getTableHeight(table),
        })
    }

    for (const reference of references) {
        if (reference.from.table !== reference.to.table)
            graph.setEdge(reference.to.table, reference.from.table)
    }

    dagre.layout(graph)

    const positions: Positions = {}

    // Dagre places centres; React Flow places top-left corners.
    for (const table of tables) {
        const { x, y } = graph.node(table.name)

        positions[table.name] = {
            x: x - TABLE_WIDTH / 2,
            y: y - getTableHeight(table) / 2,
        }
    }

    return positions
}

/** A block per domain, each a column per schema. */
function arrangeByDomain(tables: SchemaMap.Table[], gaps: Gaps): Positions {
    const positions: Positions = {}
    let top = 0

    for (const row of DOMAIN_ROWS) {
        let left = 0
        let rowHeight = 0

        for (const domain of row) {
            const inDomain = tables.filter(table => getSchemaLook(table.schema).domain === domain)

            if (inDomain.length === 0)
                continue

            const block = arrangeBlock(groupBySchema(inDomain), { x: left, y: top }, gaps)

            Object.assign(positions, block.positions)
            left += block.width + gaps.blockLeft
            rowHeight = Math.max(rowHeight, block.height)
        }

        top += rowHeight + gaps.blockTop
    }

    return positions
}

/** Columns side by side from `origin`, each stacking its tables. */
function arrangeBlock(columns: SchemaMap.Table[][], origin: XYPosition, gaps: Gaps) {
    const positions: Positions = {}
    let height = 0

    columns.forEach((column, index) => {
        let y = origin.y

        for (const table of column) {
            positions[table.name] = {
                x: origin.x + index * (TABLE_WIDTH + gaps.column),
                y,
            }
            y += getTableHeight(table) + gaps.table
        }

        height = Math.max(height, y - origin.y)
    })

    return {
        positions,
        width:  columns.length * (TABLE_WIDTH + gaps.column) - gaps.column,
        height,
    }
}

/** A column of tables per schema, in the order the migrations create the schemas; unlisted schemas last. */
function groupBySchema(tables: SchemaMap.Table[]): SchemaMap.Table[][] {
    const order = Object.keys(SCHEMAS)
    const bySchema: Record<string, SchemaMap.Table[]> = {}

    for (const table of tables) {
        if (!bySchema[table.schema])
            bySchema[table.schema] = []

        bySchema[table.schema].push(table)
    }

    const schemas = Object.keys(bySchema).sort((a, b) => getOrder(order, a) - getOrder(order, b))

    return schemas.map(schema => bySchema[schema])
}

const getOrder = (order: string[], schema: string) => {
    const index = order.indexOf(schema)

    return index === -1 ? order.length : index
}
