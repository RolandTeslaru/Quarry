import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import { TableViewer } from '@quarry/standard-ui/components/TableViewer'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { App } from '@/AppKit'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { MonacoEditor } from '@/components/MonacoEditor'
import { Pagination } from '@/components/Pagination'
import { SchemaBrowser } from './SchemaBrowser'

import ObjectType = Ontology.ObjectType
import Query      = Ontology.Query

interface Props {
    active:   boolean
    loading:  boolean
    error:    Error | null
    sidebar:  boolean
    types:    Record<ObjectType.Rid, ObjectType.Meta> | undefined
    selected: ObjectType.Rid | null
}



export function AdvancedSearch({ active, sidebar, types, selected, loading, error }: Props) {

    const form = useForm<z.input<typeof Query.Request>, unknown, Query.Request>({
        resolver:      zodResolver(Query.Request),
        defaultValues: { sql: '' },
    })

    const [submitted, setSubmitted] = useState<Query.Request>({
        sql:  '',
        page: FIRST_PAGE,
    })

    const [, [results]] = OntologySDK.useWith(
        () => null,
        query => [query.object.runSql(submitted)],
    )

    if (!active)
        return null

    function run(request: Query.Request) {
        if (request.sql === submitted.sql && submitted.page.offset === 0)
            void results.refetch()
        else
            setSubmitted(request)
    }

    function setPage(offset: number) {
        setSubmitted({
            ...submitted,
            page: {
                ...submitted.page,
                offset,
            },
        })
    }

    function startQuery(type: ObjectType.Meta) {
        const sql = `SELECT *\nFROM "${type.apiName}"\nORDER BY "${type.primaryKey}"`

        form.setValue('sql', sql, { shouldValidate: true })
    }

    const { data } = results
    const draft    = form.watch('sql').trim()

    return (
        <>
            <App.Content className='overflow-hidden'>
                <Form.Root {...form}>
                    <form onSubmit={form.handleSubmit(run)} className='shrink-0 border-b'>
                        <Form.Field
                            control={form.control}
                            name='sql'
                            render={({ field }) => (
                                <Form.Item className='gap-0'>
                                    <div className='flex items-center gap-3 border-b px-4 py-2'>
                                        <Form.Label>SQL</Form.Label>
                                        <span className='type-secondary mr-auto'>Read-only PostgreSQL</span>
                                        <Button type='submit' intent='primary' icon='play' loading={results.isFetching}>
                                            Run query
                                        </Button>
                                    </div>

                                    <Form.Control>
                                        <div className='relative h-48 min-h-24 max-h-[50vh] resize-y overflow-hidden bg-surface'>
                                            <MonacoEditor
                                                language='sql'
                                                value={field.value}
                                                onChange={field.onChange}
                                                options={{ ariaLabel: 'SQL query' }}
                                            />
                                        </div>
                                    </Form.Control>
                                    <Form.Message className='px-4 py-2' />
                                </Form.Item>
                            )}
                        />
                    </form>
                </Form.Root>

                <div key={submitted.page.offset} className='flex min-h-0 flex-1 flex-col overflow-auto'>
                    {data && submitted.sql !== draft && (
                        <p className='border-b bg-muted px-4 py-2 type-secondary'>
                            Showing the last query. Run again to see your changes.
                        </p>
                    )}

                    {results.isError && (
                        <div className='px-4'>
                            <ErrorNotice error={results.error} />
                        </div>
                    )}

                    {!submitted.sql && (
                        <Empty
                            icon='code'
                            title='Query objects'
                            description='Write a SELECT statement or start with an object type on the right.'
                        />
                    )}

                    {results.isLoading && <Skeleton className='m-4 h-40' />}

                    {data && data.rows.length > 0 && (
                        <div className='min-h-0 flex-1'>
                            <TableViewer columns={data.columns} rows={data.rows} />
                        </div>
                    )}

                    {data?.rows.length === 0 && <p className='type-secondary p-4'>No rows returned.</p>}
                </div>

                {(data || results.isLoading) && (
                    <Pagination.Nav
                        {...submitted.page}
                        nextOffset={data?.nextOffset}
                        onPage={setPage}
                    />
                )}
            </App.Content>

            {sidebar && (
                <App.RightSidebar>
                    {loading && <Skeleton className='m-4 h-40' />}
                    <ErrorNotice error={error} />
                    {!loading && !error && (
                        <SchemaBrowser
                            types={types}
                            selected={selected}
                            onExample={startQuery}
                            empty={!draft}
                        />
                    )}
                </App.RightSidebar>
            )}
        </>
    )
}
