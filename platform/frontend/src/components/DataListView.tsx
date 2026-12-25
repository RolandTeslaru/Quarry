import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import type { z } from 'zod'
import { Button } from '@quarry/standard-ui/foundations/button'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Foundations } from '@quarry/shared/domain'
import { ErrorNotice } from './ErrorNotice'
import { ListView } from './ListView'
import { Pagination } from './Pagination'

type Direction = Foundations.Sort.Direction

// What every list request has. A list's own filters come on top.
interface ListRequest {
    query:  string
    sort:   { by: string, direction: Direction }
    limit:  number
    offset: number
}

interface List {
    params:   ListRequest
    search:   (query: string) => void
    sortBy:   (by: string, direction: Direction) => void
    openPage: (offset: number) => void
}

interface DataListViewContextValue {
    list:    List
    request: Pick<UseQueryResult<{ nextOffset: number | null }>, 'data' | 'error' | 'isPlaceholderData'>
}

const DataListViewContext = createContext<DataListViewContextValue | null>(null)



/**
 * What a list asks the server for: its request schema's defaults, then what the user searches, sorts, filters and pages.
 *
 *   const list = DataListView.useList(Ontology.API.LinkType.List.Request)
 *   const [, [request]] = OntologySDK.useWith(() => null, query => [query.linkTypePage(list.params)])
 *
 *   <DataListView.Root list={list} request={request}>
 *       <DataListView.Toolbar>
 *           <DataListView.Search placeholder='Search link types…' />
 *       </DataListView.Toolbar>
 *       <DataListView.Table items={request.data?.linkTypes} columns={COLUMNS} empty='No link types yet.'>
 *           {linkType => <ListView.Row key={linkType.rid}>…</ListView.Row>}
 *       </DataListView.Table>
 *       <DataListView.Pagination />
 *   </DataListView.Root>
 */
function useList<Request extends ListRequest>(schema: z.ZodType<Request>) {

    const [params, setParams] = useState(() => schema.parse({}))

    // Whatever else changes, the list starts again from its first page.
    function set(changes: Partial<Request>) {
        setParams(current => ({ ...current, offset: 0, ...changes }))
    }

    return {
        params,
        set,
        search:   (query: string) => set({ query } as Partial<Request>),
        sortBy:   (by: string, direction: Direction) => set({ sort: { by, direction } } as Partial<Request>),
        openPage: (offset: number) => set({ offset } as Partial<Request>),
    }
}



function Root({ list, request, children }: DataListViewContextValue & { children: ReactNode }) {
    return (
        <DataListViewContext value={{ list, request }}>
            <div className='flex flex-col gap-3'>{children}</div>
        </DataListViewContext>
    )
}



function Toolbar({ className, ...props }: ComponentProps<'div'>) {
    return <div className={cn('flex flex-wrap items-center gap-2', className)} {...props} />
}



function Search({ placeholder }: { placeholder: string }) {

    const { list } = useContext(DataListViewContext)!

    return (
        <SearchInput
            size='sm'
            wrapperClassName='w-64'
            aria-label={placeholder}
            placeholder={placeholder}
            defaultValue={list.params.query}
            onSearch={text => list.search(text.trim())}
        />
    )
}



interface TableProps<Item> extends Pick<ComponentProps<typeof ListView.Root>, 'size' | 'onCard' | 'aria-label'> {
    items:    Item[] | undefined            // none until they're loaded
    columns:  readonly DataListView.Column[]
    empty:    string
    children: (item: Item) => ReactNode
}



function Table<Item>({ items, columns, empty, children, ...props }: TableProps<Item>) {

    const { list, request } = useContext(DataListViewContext)!

    if (request.error)
        return <ErrorNotice error={request.error} />

    if (items?.length === 0) {
        const { query } = list.params

        return <p className='type-secondary'>{query ? `Nothing matches “${query}”.` : empty}</p>
    }

    return (
        <ListView.Root aria-busy={!items || request.isPlaceholderData} {...props}>
            <ListView.Header>
                {columns.map(column => <ColumnHeader key={column.label} {...column} />)}
            </ListView.Header>
            <ListView.Body>
                {items
                    ? items.map(children)
                    : <SkeletonRows columns={columns} count={list.params.limit} />}
            </ListView.Body>
        </ListView.Root>
    )
}



function ColumnHeader({ label, className, hidden, sort, direction = 'asc' }: DataListView.Column) {

    const { list } = useContext(DataListViewContext)!

    if (hidden)
        return <ListView.Column className={className}><span className='sr-only'>{label}</span></ListView.Column>

    if (!sort)
        return <ListView.Column className={className}>{label}</ListView.Column>

    const current = list.params.sort.by === sort ? list.params.sort.direction : null

    function changeSort() {
        if (current)
            list.sortBy(sort!, current === 'asc' ? 'desc' : 'asc')
        else
            list.sortBy(sort!, direction)
    }

    return (
        <ListView.Column
            className={className}
            aria-sort={current ? ARIA_SORT[current] : 'none'}
        >
            <Button
                variant='minimal'
                size='sm'
                endIcon={current && SORT_ICONS[current]}
                className='-mx-1.5 px-1.5 text-[length:inherit] font-normal text-muted-foreground'
                onClick={changeSort}
            >
                {label}
            </Button>
        </ListView.Column>
    )
}

const ARIA_SORT  = { asc: 'ascending', desc: 'descending' } as const
const SORT_ICONS = { asc: 'arrow-up', desc: 'arrow-down' } as const



const SKELETON_WIDTHS = ['w-2/5', 'w-3/5', 'w-1/3', 'w-1/2', 'w-1/4']



function SkeletonRows({ columns, count }: { columns: readonly DataListView.Column[], count: number }) {
    return Array.from({ length: count }, (_, index) => (
        <ListView.Row key={index}>
            {columns.map((column, position) => (
                <ListView.Cell key={column.label}>
                    {!column.hidden && (
                        <Skeleton
                            className={cn(
                                'h-3 bg-foreground/10',
                                position ? 'w-2/3' : SKELETON_WIDTHS[index % SKELETON_WIDTHS.length],
                            )}
                        />
                    )}
                </ListView.Cell>
            ))}
        </ListView.Row>
    ))
}



function Pages() {

    const { list, request } = useContext(DataListViewContext)!

    // Unknown while a page loads: the bar waits. After an error the way back stays open.
    let nextOffset = request.isPlaceholderData ? undefined : request.data?.nextOffset

    if (request.error)
        nextOffset = null

    return (
        <Pagination
            limit={list.params.limit}
            offset={list.params.offset}
            nextOffset={nextOffset}
            onPage={list.openPage}
        />
    )
}



export const DataListView = {
    useList,
    Root,
    Toolbar,
    Search,
    Table,
    Pagination: Pages,
}

export namespace DataListView {

    export interface Column<Request extends ListRequest = ListRequest> {
        label:      string
        className?: string
        hidden?:    boolean                     // read out only: the column of a row's menu
        sort?:      Request['sort']['by']
        direction?: Direction                   // of its first click: A to Z unless it says otherwise
    }
}
