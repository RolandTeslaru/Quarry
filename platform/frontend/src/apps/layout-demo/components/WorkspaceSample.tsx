import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKitNext'
import { Detail, Details } from '@/components/Details'
import { MonacoEditor } from '@/components/MonacoEditor'
import { samples } from './samples'

const SOURCE = `import polars as pl


def clean_intermediaries(rows: pl.DataFrame) -> pl.DataFrame:
    return rows.with_columns(
        pl.col("name").str.strip_chars(),
        pl.col("country_codes").str.to_uppercase(),
    )


def active_intermediaries(rows: pl.DataFrame) -> pl.DataFrame:
    cleaned = clean_intermediaries(rows)

    return cleaned.filter(pl.col("status") == "Active")
`



export function WorkspaceSample({ details }: { details: boolean }) {
    return (
        <>
            <App.Content className='overflow-hidden'>
                <div className='type-secondary flex h-8 shrink-0 items-center gap-2 border-b px-3'>
                    <Icon name='document' size={14} />
                    transforms / clean / intermediaries.py
                </div>

                <div className='surface-panel relative min-h-0 flex-1'>
                    <MonacoEditor language='python' value={SOURCE} />
                </div>
            </App.Content>

            {details && (
                <App.RightSidebar className='w-72 max-w-[36vw]'>
                    <div className='border-b p-4'>
                        <h2 className='type-section-title'>intermediaries</h2>
                        <span className='type-secondary'>Sample output · First row</span>
                    </div>

                    <Details className='grid-cols-[auto_1fr] p-4'>
                        {samples.properties.rows.map(([name, , , value]) => (
                            <Detail key={name} label={name}>{value}</Detail>
                        ))}
                    </Details>
                </App.RightSidebar>
            )}
        </>
    )
}
