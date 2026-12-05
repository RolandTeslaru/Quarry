import { useMemo } from 'react'
import type { Architecture } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { App } from '@/AppKit'
import { ArchitectureSDK } from '../../sdk'
import { getSchemaLook, SCHEMAS } from '../SchemaMap/schemas'

interface Props {
    schemaMap: Architecture.SchemaMap
}

/** The schemas, each with its colour and table count: a panel at the right, where each one is turned on or off. */
export function SchemaList({ schemaMap }: Props) {
    const hiddenSchemas = ArchitectureSDK.useStore(state => state.hiddenSchemas)

    const counts = useMemo(() => getTableCounts(schemaMap), [schemaMap])

    // The migrations' order; a schema added since the list was written goes last.
    const listed = Object.keys(SCHEMAS).filter(schema => counts[schema])
    const unlisted = Object.keys(counts).filter(schema => !SCHEMAS[schema])

    return (
        <App.Float.RightSidebar className='flex flex-col gap-1 self-start p-3'>
            <p className='pb-1 text-xs font-semibold'>Schemas</p>

            {[...listed, ...unlisted].map(schema => (
                <label key={schema} className='flex items-center gap-2 text-xs'>
                    <Checkbox
                        checked={!hiddenSchemas.has(schema)}
                        onCheckedChange={() => ArchitectureSDK.actions.schemaMap.toggleSchema(schema)}
                    />
                    <span
                        className='size-3 shrink-0 rounded-xs'
                        style={{ backgroundColor: `var(${getSchemaLook(schema).tint})` }}
                    />
                    <span className='min-w-0 flex-1 truncate'>{schema}</span>
                    <span className='text-muted-foreground'>{counts[schema]}</span>
                </label>
            ))}
        </App.Float.RightSidebar>
    )
}

function getTableCounts(schemaMap: Architecture.SchemaMap): Record<string, number> {
    const counts: Record<string, number> = {}

    for (const table of Object.values(schemaMap.tables))
        counts[table.schema] = (counts[table.schema] ?? 0) + 1

    return counts
}
