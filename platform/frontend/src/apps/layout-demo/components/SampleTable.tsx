import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Table } from '@quarry/standard-ui/foundations/table'
import { App } from '@/AppKitNext'
import { Details, Detail } from '@/components/Details'
import { samples, views, type TableView } from './samples'

interface Props {
    view:    TableView
    details: boolean
}



export function SampleTable({ view, details }: Props) {

    const { columns, rows }  = samples[view]
    const [selected, select] = useState(rows[0])

    return (
        <>
            <App.Content className='surface-panel'>
                <Table.Root>
                    <Table.Header>
                        <Table.Row>
                            {columns.map(column => (
                                <Table.Head key={column} className='h-8 whitespace-nowrap px-4'>
                                    {column}
                                </Table.Head>
                            ))}
                        </Table.Row>
                    </Table.Header>

                    <Table.Body>
                        {rows.map(row => (
                            <Table.Row
                                key={row[0]}
                                aria-selected={row === selected}
                                className='cursor-pointer aria-selected:bg-highlight'
                                onClick={() => select(row)}
                            >
                                <Table.Cell className='py-1 pl-2'>
                                    <Button
                                        variant='minimal'
                                        size='sm'
                                        aria-pressed={row === selected}
                                    >
                                        {row[0]}
                                    </Button>
                                </Table.Cell>

                                {columns.slice(1).map((column, index) => (
                                    <Table.Cell key={column} className='whitespace-nowrap px-4'>
                                        {row[index + 1]}
                                    </Table.Cell>
                                ))}
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table.Root>
            </App.Content>

            {details && (
                <App.RightSidebar className='w-72 max-w-[36vw]'>
                    <div className='border-b p-4'>
                        <h2 className='type-section-title'>{selected[0]}</h2>
                        <span className='type-secondary'>{views[view].label}</span>
                    </div>

                    <Details className='grid-cols-[auto_1fr] p-4'>
                        {columns.slice(1).map((column, index) => (
                            <Detail key={column} label={column}>{selected[index + 1]}</Detail>
                        ))}
                    </Details>
                </App.RightSidebar>
            )}
        </>
    )
}
