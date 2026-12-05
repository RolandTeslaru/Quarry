import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import type { Architecture } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { HEADER_HEIGHT, ROW_HEIGHT, TABLE_WIDTH } from './layouts'
import { getSchemaLook } from './schemas'

const HANDLE_CLASS = 'size-0! min-h-0! min-w-0! border-0! opacity-0'

export type TableNodeDriver = Node<TableNodeData, 'table'>

export interface TableNodeData extends Record<string, unknown> {
    table:   Architecture.SchemaMap.Table
    /** What each column is, by name: `PK`, `FK`, `RID` or several. Columns that are none are left out. */
    markers: Record<string, string>
    isFaded: boolean
}

/** A column's handle on one side: a reference leaves or arrives on the side facing the other table. */
export const getHandleId = (column: string, side: 'left' | 'right') => `${column}:${side}`

/** A table: its name on its schema's colour, then a row per column, each with a handle on either side. */
export const TableNode = memo(function TableNode({ data, selected }: NodeProps<TableNodeDriver>) {
    const { table, markers, isFaded } = data
    const tint = getSchemaLook(table.schema).tint

    return (
        <div
            className={cn(
                'overflow-hidden rounded-sm border bg-card text-card-foreground shadow-xs transition-opacity',
                selected && 'border-primary',
                isFaded && 'opacity-25',
            )}
            style={{ width: TABLE_WIDTH }}
        >
            <div
                className='flex items-center gap-2 border-b px-2'
                style={{
                    height:          HEADER_HEIGHT,
                    backgroundColor: `color-mix(in oklab, var(${tint}) 25%, var(--card))`,
                }}
            >
                <span className='size-2.5 shrink-0 rounded-xs' style={{ backgroundColor: `var(${tint})` }} />
                <p className='min-w-0 flex-1 truncate text-xs font-semibold' title={table.name}>
                    {table.name}
                </p>
                {table.hasRowLevelSecurity && <span className='text-[10px] text-muted-foreground'>RLS</span>}
            </div>

            {table.columns.map(column => (
                <div
                    key={column.name}
                    className='relative flex items-center gap-2 px-2 text-[11px] even:bg-muted/40'
                    style={{ height: ROW_HEIGHT }}
                >
                    <Handle
                        type='target'
                        id={getHandleId(column.name, 'left')}
                        position={Position.Left}
                        isConnectable={false}
                        className={HANDLE_CLASS}
                    />
                    <Handle
                        type='source'
                        id={getHandleId(column.name, 'left')}
                        position={Position.Left}
                        isConnectable={false}
                        className={HANDLE_CLASS}
                    />

                    <span className='w-9 shrink-0 text-[9px] font-semibold text-muted-foreground'>
                        {markers[column.name]}
                    </span>
                    <span className='min-w-0 flex-1 truncate' title={column.name}>
                        {column.name}
                    </span>
                    <span className='max-w-24 shrink-0 truncate text-muted-foreground' title={column.type}>
                        {column.type}
                    </span>

                    <Handle
                        type='target'
                        id={getHandleId(column.name, 'right')}
                        position={Position.Right}
                        isConnectable={false}
                        className={HANDLE_CLASS}
                    />
                    <Handle
                        type='source'
                        id={getHandleId(column.name, 'right')}
                        position={Position.Right}
                        isConnectable={false}
                        className={HANDLE_CLASS}
                    />
                </div>
            ))}
        </div>
    )
})
