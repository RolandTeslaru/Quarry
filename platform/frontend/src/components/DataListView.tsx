import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import type { z } from 'zod'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ButtonGroup } from '@quarry/standard-ui/foundations/button-group'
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
    searchText?: string                     // only if it can be searched
    query?:      string                     // the same, in the lists that aren't renamed yet
    sort:        { by: string, direction: Direction }
    limit:       number
    offset:      number
}

interface List {
    params:     ListRequest
    searchText: string | undefined
    search:     (text: string) => void
    sortBy:     (by: string, direction: Direction) => void
    openPage:   (offset: number) => void
}

interface Page<Item = unknown> {
    items:      Item[]
    nextOffset: number | null
}

type PageRequest<T extends Page = Page> = Pick<UseQueryResult<T>, 'data' | 'error' | 'isPlaceholderData'>

interface DataListViewContextValue {
    list:    List
    request: PageRequest
}

const DataListViewContext = createContext<DataListViewContextValue | null>(null)



/**
 * What a list asks the server for: its request schema's defaults over what's `given`, then what the user searches,
 * sorts, filters and pages.
 *
 *   const list = DataListView.useList(Ontology.API.LinkType.List.Request)
 *   const [, [request]] = OntologySDK.useWith(() => null, query => [query.linkType.list(list.params)])
 *
 *   <DataListView.Root list={list} request={request}>
 *       <DataListView.Toolbar>
 *           <DataListView.Search placeholder='Search link types…' />
 *       </DataListView.Toolbar>
 *       <DataListView.Table request={request} columns={COLUMNS} empty='No link types yet.'>
 *           {(linkType, page) => <ListView.Row key={linkType.rid}>…</ListView.Row>}
 *       </DataListView.Table>
 *       <DataListView.Pagination />
 *   </DataListView.Root>
 */
function useList<Request extends ListRequest>(schema: z.ZodType<Request>, given: Partial<Request> = {}) {

    const [params, setParams] = useState(() => schema.parse(given))

    let searchField: 'searchText' | 'query' = 'query'

    if ('searchText' in params)
        searchField = 'searchText'

    // Whatever else changes, the list starts again from its first page.
    function set(changes: Partial<Request>) {
        setParams(current => ({ ...current, offset: 0, ...changes }))
    }

    return {
        params,
        set,
        searchText: params[searchField],
        search:     (text: string) => set({ [searchField]: text } as Partial<Request>),
        sortBy:     (by: string, direction: Direction) => set({ sort: { by, direction } } as Partial<Request>),
        openPage:   (offset: number) => set({ offset } as Partial<Request>),
    }
}



function Root({ list, request, children }: DataListViewContextValue & { children: ReactNode }) {
    return (
        <DataListViewContext value={{ list, request }}>
            <div data-slot='data-list' className='flex flex-col gap-3'>{children}</div>
        </DataListViewContext>
    )
}



function Toolbar({ className, ...props }: ComponentProps<'div'>) {
    return <div className={cn('flex flex-wrap items-center gap-2', className)} {...props} />
}



interface SearchProps {
    placeholder: string
    /** Its list, when it's outside the Root: in a home's toolbar. */
    list?:       List
    className?:  string
    /** After it searches: a home opens the tab with the results. */
    onSearch?:   (text: string) => void
}



function Search({ placeholder, list: given, className, onSearch }: SearchProps) {

    const context = useContext(DataListViewContext)
    const list    = given ?? context!.list

    // Untrimmed: the input takes it back, and would lose the space of a word about to follow. The server trims it.
    function search(text: string) {
        list.search(text)
        onSearch?.(text.trim())
    }

    return (
        <SearchInput
            size='sm'
            wrapperClassName={cn('w-64', className)}
            aria-label={placeholder}
            placeholder={placeholder}
            defaultValue={list.searchText}
            onSearch={search}
        />
    )
}



interface FilterProps {
    label:    string
    active:   boolean
    onClear:  () => void
    children: ReactNode
}



/**
 * One of the list's filters: what opens it, with a cross to clear it while it's on.
 *
 *   <DataListView.Filter label='Status' active={…} onClear={…}>
 *       <DropdownMenu.Trigger asChild><DataListView.FilterButton label='Status'>Failed</DataListView.FilterButton></…>
 *   </DataListView.Filter>
 */
function Filter({ label, active, onClear, children }: FilterProps) {
    return (
        <ButtonGroup aria-label={`${label} filter`}>
            {children}
            {active && (
                <Button
                    size='sm'
                    intent='active'
                    icon='cross'
                    className='px-1.5'
                    aria-label={`Clear the ${label} filter`}
                    onClick={onClear}
                />
            )}
        </ButtonGroup>
    )
}



/** What a filter keeps, as its button: `Status: Failed`, or any without children. */
function FilterButton({ label, children, ...props }: ComponentProps<typeof Button> & { label: string }) {
    return (
        <Button size='sm' intent={children ? 'active' : 'none'} endIcon='caret-down' className='max-w-60' {...props}>
            <span className='truncate'>
                <span className={cn(!children && 'text-muted-foreground')}>{label}:</span> {children || 'any'}
            </span>
        </Button>
    )
}



interface TableProps<T extends Page> extends Pick<ComponentProps<typeof ListView.Root>, 'size' | 'onCard' | 'aria-label'> {
    request:  PageRequest<T>
    columns:  readonly DataListView.Column[]
    empty:    ReactNode
    /** An item's row. The page has what came beside its items. */
    children: (item: T['items'][number], page: T) => ReactNode
}



function Table<T extends Page>({ request, columns, empty, children, ...props }: TableProps<T>) {

    const { list } = useContext(DataListViewContext)!

    const { data: page, error, isPlaceholderData } = request

    if (error)
        return <ErrorNotice error={error} />

    if (page && !page.items.length) {
        const { searchText } = list

        if (searchText)
            return <p className='type-secondary'>Nothing matches “{searchText}”.</p>

        if (typeof empty === 'string')
            return <p className='type-secondary'>{empty}</p>

        return empty
    }

    return (
        <ListView.Root aria-busy={!page || isPlaceholderData} {...props}>
            <ListView.Header>
                {columns.map(column => <ColumnHeader key={column.label} {...column} />)}
            </ListView.Header>
            <ListView.Body>
                {!page && <SkeletonRows columns={columns} count={list.params.limit} />}
                {page && page.items.map(item => children(item, page))}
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
        <Pagination.Nav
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
    Filter,
    FilterButton,
    Table,
    Pagination: Pages,
}

export namespace DataListView {

    /** The query for a page of these items. */
    export type Request<Item> = PageRequest<Page<Item>>

    /** What `useList` returns. */
    export type List<Request extends ListRequest> = ReturnType<typeof useList<Request>>

    export interface Column<Request extends ListRequest = ListRequest> {
        label:      string
        className?: string
        hidden?:    boolean                     // read out only: the column of a row's menu
        sort?:      Request['sort']['by']
        direction?: Direction                   // of its first click: A to Z unless it says otherwise
    }
}
