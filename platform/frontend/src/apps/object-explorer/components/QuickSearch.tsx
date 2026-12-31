import { useLayoutEffect, useRef } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Card } from '@quarry/standard-ui/foundations/card'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Icon } from '@quarry/standard-ui/icons'
import { App } from '@/AppKit'
import { ObjectExplorerSDK } from '@/SDKs/ObjectExplorerSDK/sdk'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { Filters } from '@/SDKs/OntologySDK/ui/ObjectSearch/Filters'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'
import { ObjectResults } from './ObjectResults'
import { SortMenu } from './SortMenu'

import Filter      = Ontology.Query.Filter
import Quicksearch = Ontology.Query.Quicksearch
import ObjectType  = Ontology.ObjectType

const route = getRouteApi('/_shell/object-explorer/$rid')

interface Props {
    request:   Quicksearch.Request
    results:   UseQueryResult<Quicksearch.Response>
    types:     UseQueryResult<Record<ObjectType.Rid, ObjectType.Meta>>
    selection: UseQueryResult<ObjectType>
    sidebar:   boolean
}



export function QuickSearch({ request, results, types, selection, sidebar }: Props) {

    const app         = App.useApp()
    const exploration = ObjectExplorerSDK.useStore(state => state.exploration!)
    const navigate    = route.useNavigate()
    const content     = useRef<HTMLElement>(null)

    const { text, filters, sort, page } = request

    const data       = results.data
    const loading    = results.isPending || results.isPlaceholderData || types.isLoading
    const resultKey  = JSON.stringify(request)
    const objectType = selection.data

    useLayoutEffect(() => {
        content.current?.scrollTo({ top: 0 })
    }, [resultKey])

    function setText(value: string) {
        void navigate({
            search: previous => ({
                ...previous,
                text:   value || undefined,
                offset: undefined,
            }),
            replace: true,
        })
    }

    function setFilters(next: Filter[]) {
        const changedType = next[0] !== filters[0]

        void navigate({
            search: {
                text:    text || undefined,
                filters: next.length ? next : undefined,
                sort:    changedType && sort?.by === 'property' ? undefined : sort,
            },
        })
    }

    function setSort(value?: Ontology.Query.Sort) {
        void navigate({
            search: previous => ({
                ...previous,
                sort:   value,
                offset: undefined,
            }),
        })
    }

    function setPage(offset: number) {
        void navigate({
            search: previous => ({
                ...previous,
                offset: offset || undefined,
            }),
        })
    }

    function refresh() {
        void results.refetch()

        if (types.isError)
            void types.refetch()

        if (selection.isError)
            void selection.refetch()
    }

    function viewResults() {
        content.current?.scrollTo({ top: 0 })
        content.current?.focus()
    }

    const refreshButton = (
        <Button
            variant='minimal'
            icon='refresh'
            aria-label='Refresh results'
            loading={results.isFetching}
            onClick={refresh}
        />
    )

    return (
        <>
            <App.Content ref={content} tabIndex={-1} className='outline-none'>
                <div className='mx-auto flex w-full max-w-5xl shrink-0 flex-col gap-5 p-5 lg:p-7'>
                    <SearchInput
                        aria-label='Search objects'
                        placeholder='Search objects…'
                        className='h-11 pr-11 pl-5 md:text-base'
                        wrapperClassName='shrink-0 [&_svg]:right-4'
                        defaultValue={text}
                        maxLength={512}
                        onSearch={setText}
                    />

                    {objectType && <IndexationNotice objectTypeRid={objectType.rid} />}

                    <Card.Root className='gap-0 py-0'>
                        <Card.Header className='flex min-h-12 shrink-0 items-center gap-2 border-b py-2!'>
                            <Icon name='database' className='size-4 text-muted-foreground' />
                            <h2 className='mr-auto text-sm font-semibold'>Results</h2>
                            <SortMenu request={request} objectType={objectType} onSort={setSort} />
                            {!sidebar && refreshButton}
                        </Card.Header>

                        <Card.Content key={resultKey} aria-label='Object results' role='region' className='p-2'>
                            <ErrorNotice error={results.error ?? types.error ?? selection.error} />

                            {loading && (
                                <ListView.Skeleton
                                    onCard
                                    aria-label='Loading objects'
                                    count={page.limit}
                                    rowClassName='h-11 gap-3'
                                    iconClassName='size-6'
                                />
                            )}

                            {data && !loading && !types.error && (
                                <ObjectResults
                                    items={data.items}
                                    types={types.data}
                                    objectType={objectType}
                                />
                            )}
                        </Card.Content>

                        {data && (
                            <Pagination.Nav
                                {...page}
                                nextOffset={loading ? undefined : data.nextOffset}
                                onPage={setPage}
                            />
                        )}
                    </Card.Root>
                </div>
            </App.Content>

            {sidebar && (
                <App.RightSidebar className='flex flex-col overflow-hidden'>
                    <div className='border-b px-2 py-1.5'>
                        <Button variant='minimal' size='sm' icon='chevron-left' asChild>
                            <Link to='/object-explorer'>Back to home</Link>
                        </Button>
                    </div>

                    <div className='flex shrink-0 flex-col gap-2 border-b p-4'>
                        <h2 className='flex items-center gap-2 text-sm font-semibold'>
                            <App.Glyph glyph={app.glyph} size={22} />
                            <span className='truncate'>{exploration.name}</span>
                        </h2>
                        <span className='type-secondary'>Source: All objects</span>
                    </div>

                    <div className='flex shrink-0 items-center justify-between border-b px-4 py-2'>
                        <h3 className='text-sm font-medium'>Filter path</h3>
                        <Button
                            size='icon-sm'
                            variant='minimal'
                            icon='trash'
                            aria-label='Clear all filters'
                            disabled={!filters.length}
                            onClick={() => setFilters([])}
                        />
                    </div>

                    <Filters
                        key={JSON.stringify(filters)}
                        backgroundClassName='bg-(--surface-content) dark:bg-(--dark-gray-0)'
                        request={request}
                        loading={results.isPending || types.isLoading}
                        types={types.data}
                        objectType={objectType}
                        onChange={setFilters}
                    >
                        <footer className='flex shrink-0 items-center justify-between gap-2 border-t p-2'>
                            <Button size='sm' variant='outlined' disabled={!data} onClick={viewResults}>
                                View results
                            </Button>
                            {refreshButton}
                        </footer>
                    </Filters>
                </App.RightSidebar>
            )}
        </>
    )
}
