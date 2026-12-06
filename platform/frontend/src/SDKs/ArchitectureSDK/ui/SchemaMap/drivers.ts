import { MarkerType, type XYPosition } from '@xyflow/react'
import type { Architecture } from '@quarry/shared/domain'
import { getTableHeight, TABLE_WIDTH } from './layouts'
import { getSchemaLook } from './schemas'
import type { ReferenceEdgeDriver } from './ReferenceEdge'
import { getHandleId, type TableNodeDriver } from './TableNode'

type SchemaMap = Architecture.SchemaMap
type TableName = Architecture.SchemaMap.TableName
type Reference = Architecture.SchemaMap.Reference

const FADED_EDGE_OPACITY = 0.08

const DASHES: Record<Reference['kind'], string | undefined> = {
    'foreign-key': undefined,
    'subtype':     '6 4',
    'rid':         '2 4',
}

/** What's shown: the tables of schemas left on, and the references of kinds left on between them. */
export function getVisible(schemaMap: SchemaMap, hiddenSchemas: Set<string>, hiddenKinds: Set<Reference['kind']>) {
    const tables = Object.values(schemaMap.tables).filter(table => !hiddenSchemas.has(table.schema))
    const names = new Set(tables.map(table => table.name))

    const references = schemaMap.references.filter(reference =>
        !hiddenKinds.has(reference.kind) &&
        names.has(reference.from.table) &&
        names.has(reference.to.table))

    return {
        tables,
        references,
    }
}

/** Each table's column markers, from its primary key and every reference leaving it. */
export function getMarkers(schemaMap: SchemaMap): Record<TableName, Record<string, string>> {
    const markers: Record<TableName, Record<string, Set<string>>> = {}

    for (const table of Object.values(schemaMap.tables)) {
        markers[table.name] = {}

        for (const column of table.columns) {
            if (column.isPrimaryKey)
                markers[table.name][column.name] = new Set(['PK'])
        }
    }

    for (const reference of schemaMap.references) {
        const column = reference.from.column
        const marker = reference.kind === 'rid' ? 'RID' : 'FK'

        if (!markers[reference.from.table][column])
            markers[reference.from.table][column] = new Set()

        markers[reference.from.table][column].add(marker)
    }

    const joined: Record<TableName, Record<string, string>> = {}

    for (const [table, columns] of Object.entries(markers)) {
        joined[table] = {}

        for (const [column, set] of Object.entries(columns))
            joined[table][column] = [...set].join(' ')
    }

    return joined
}

/** The focused table and the tables its shown references reach; everything when nothing is focused. */
export function getNeighbours(focusedTable: TableName | null, references: Reference[]): Set<TableName> | null {
    if (!focusedTable)
        return null

    const neighbours = new Set([focusedTable])

    for (const reference of references) {
        if (reference.from.table === focusedTable)
            neighbours.add(reference.to.table)

        if (reference.to.table === focusedTable)
            neighbours.add(reference.from.table)
    }

    return neighbours
}

export function createTableDrivers(
    tables:    Architecture.SchemaMap.Table[],
    positions: Record<TableName, XYPosition>,
    markers:   Record<TableName, Record<string, string>>,
): TableNodeDriver[] {
    return tables.map(table => ({
        id:       table.name,
        type:     'table',
        position: positions[table.name],
        width:    TABLE_WIDTH,
        height:   getTableHeight(table),
        data: {
            table,
            markers: markers[table.name],
            isFaded: false,
        },
    }))
}

/** The same nodes, faded outside the focused table's neighbours. */
export function applyFocus(drivers: TableNodeDriver[], neighbours: Set<TableName> | null): TableNodeDriver[] {
    const focused: TableNodeDriver[] = []

    for (const driver of drivers) {
        const isFaded = neighbours !== null && !neighbours.has(driver.id)

        focused.push({
            ...driver,
            data: {
                ...driver.data,
                isFaded,
            },
        })
    }

    return focused
}

/**
 * A line per reference, coloured by the table it points at. It leaves and arrives on the sides facing each other,
 * read from where the tables are now, so it follows a drag. Its dot runs the way the reference points.
 */
export function createReferenceDrivers(
    references:   Reference[],
    drivers:      TableNodeDriver[],
    focusedTable: TableName | null,
    isMoving:     boolean,
): ReferenceEdgeDriver[] {
    const centres: Record<TableName, number> = {}

    for (const driver of drivers)
        centres[driver.id] = driver.position.x + TABLE_WIDTH / 2

    return references.map(reference => {
        const tint = `var(${getSchemaLook(reference.to.table.split('.')[0]).tint})`
        const touchesFocus = reference.from.table === focusedTable || reference.to.table === focusedTable
        const isFaded = focusedTable !== null && !touchesFocus
        const sides = getSides(centres[reference.from.table], centres[reference.to.table], reference)
        const from = `${reference.from.table}.${reference.from.column}`
        const to = `${reference.to.table}.${reference.to.column}`

        return {
            id:           `${reference.kind}:${from}>${to}`,
            type:         'reference',
            source:       reference.from.table,
            sourceHandle: getHandleId(reference.from.column, sides.source),
            target:       reference.to.table,
            targetHandle: getHandleId(reference.to.column, sides.target),
            markerEnd: {
                type:  MarkerType.ArrowClosed,
                color: tint,
            },
            style: {
                stroke:          tint,
                strokeDasharray: DASHES[reference.kind],
                opacity:         isFaded ? FADED_EDGE_OPACITY : 1,
            },
            data: {
                isMoving,
            },
        }
    })
}

/** A table's reference to itself loops out on the right. */
function getSides(fromCentre: number, toCentre: number, reference: Reference) {
    if (reference.from.table === reference.to.table) {
        return {
            source: 'right',
            target: 'right',
        } as const
    }

    if (fromCentre > toCentre) {
        return {
            source: 'left',
            target: 'right',
        } as const
    }

    return {
        source: 'right',
        target: 'left',
    } as const
}
