import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import type { z } from 'zod'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ButtonGroup } from '@quarry/standard-ui/foundations/button-group'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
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
    getFilter:  (by: string) => string[]
    filterBy:   (by: string, values: string[]) => void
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
        getFilter:  (by: string) => params[by as keyof Request] as string[],
        filterBy:   (by: string, values: string[]) => set({ [by]: values } as Partial<Request>),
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



// Any list's column: the keys it sorts and filters by are checked where it's declared.
type AnyColumn = Omit<DataListView.Column, 'filter'> & { filter?: DataListView.ColumnFilter }

interface TableProps<T extends Page> extends Pick<ComponentProps<typeof ListView.Root>, 'size' | 'onCard' | 'aria-label'> {
    request:  PageRequest<T>
    columns:  readonly AnyColumn[]
    empty:    ReactNode
    /** An item's row. The page has what came beside its items. */
    children: (item: T['items'][number], page: T) => ReactNode
}



function Table<T extends Page>({ request, columns, empty, children, ...props }: TableProps<T>) {

    const { list } = useContext(DataListViewContext)!

    const { data: page, error, isPlaceholderData } = request

    if (error)
        return <ErrorNotice error={error} />

    const filtered = columns.some(({ filter }) => filter && list.getFilter(filter.by).length > 0)
    const isEmpty  = page && !page.items.length

    // While a column filters, its header stays: that's where the filter is cleared.
    if (isEmpty && !filtered) {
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
                {isEmpty && (
                    <ListView.Row>
                        <ListView.Cell secondary colSpan={columns.length}>Nothing matches this filter.</ListView.Cell>
                    </ListView.Row>
                )}
            </ListView.Body>
        </ListView.Root>
    )
}



const HEADER_BUTTON = '-mx-1.5 px-1.5 text-[length:inherit] font-normal text-muted-foreground'



function ColumnHeader(column: AnyColumn) {

    const { label, className, hidden, sort, direction = 'asc', filter } = column

    const { list } = useContext(DataListViewContext)!

    if (hidden)
        return <ListView.Column className={className}><span className='sr-only'>{label}</span></ListView.Column>

    const current = getDirection(list, sort)

    if (filter)
        return (
            <ListView.Column className={className} aria-sort={ARIA_SORT[current ?? 'none']}>
                <ColumnMenu column={column} filter={filter} />
            </ListView.Column>
        )

    if (!sort)
        return <ListView.Column className={className}>{label}</ListView.Column>

    function changeSort() {
        if (current)
            list.sortBy(sort!, OPPOSITE[current])
        else
            list.sortBy(sort!, direction)
    }

    return (
        <ListView.Column className={className} aria-sort={ARIA_SORT[current ?? 'none']}>
            <Button
                variant='minimal'
                size='sm'
                endIcon={current && SORT_ICONS[current]}
                className={HEADER_BUTTON}
                onClick={changeSort}
            >
                {label}
            </Button>
        </ListView.Column>
    )
}

const ARIA_SORT  = { none: 'none', asc: 'ascending', desc: 'descending' } as const
const SORT_ICONS = { asc: 'arrow-up', desc: 'arrow-down' } as const
const OPPOSITE   = { asc: 'desc', desc: 'asc' } as const



// The direction the list is sorted by this key, if it is.
function getDirection(list: List, sort: string | undefined): Direction | undefined {
    if (list.params.sort.by === sort)
        return list.params.sort.direction
}



interface ColumnMenuProps {
    column: AnyColumn
    filter: DataListView.ColumnFilter
}



/** A column's header that opens how to sort and filter by it, with how many values are chosen beside its label. */
function ColumnMenu({ column, filter }: ColumnMenuProps) {

    const { label, sort, sortLabels } = column

    const { list } = useContext(DataListViewContext)!

    const chosen  = list.getFilter(filter.by)
    const current = getDirection(list, sort)

    let icon: IconName = 'caret-down'

    if (current)
        icon = SORT_ICONS[current]

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' endIcon={icon} className={HEADER_BUTTON}>
                    {label}
                    {chosen.length > 0 && <Badge variant='active' size='sm'>{chosen.length}</Badge>}
                </Button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Content className='w-36'>
                {sort && <SortSubmenu sort={sort} labels={sortLabels} />}
                <FilterSubmenu filter={filter} />
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}



const DEFAULT_SORT_LABELS: Record<Direction, string> = { asc: 'Ascending', desc: 'Descending' }

interface SortSubmenuProps {
    sort:    string
    labels?: Record<Direction, string>
}



function SortSubmenu({ sort, labels = DEFAULT_SORT_LABELS }: SortSubmenuProps) {

    const { list } = useContext(DataListViewContext)!

    return (
        <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>
                <Icon name='sort' />
                Sort by
            </DropdownMenu.SubTrigger>

            <DropdownMenu.SubContent className='w-40'>
                <DropdownMenu.RadioGroup
                    value={getDirection(list, sort) ?? ''}
                    onValueChange={direction => list.sortBy(sort, direction as Direction)}
                >
                    <DropdownMenu.RadioItem value='asc'>{labels.asc}</DropdownMenu.RadioItem>
                    <DropdownMenu.RadioItem value='desc'>{labels.desc}</DropdownMenu.RadioItem>
                </DropdownMenu.RadioGroup>
            </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
    )
}



interface FilterSubmenuProps {
    filter: DataListView.ColumnFilter
}



function FilterSubmenu({ filter }: FilterSubmenuProps) {

    const { list } = useContext(DataListViewContext)!

    const chosen = list.getFilter(filter.by)

    function handleChange(values: string[]) {
        list.filterBy(filter.by, values)
    }

    function toggle(value: string, checked: boolean) {
        if (checked)
            handleChange([...chosen, value])
        else
            handleChange(chosen.filter(other => other !== value))
    }

    return (
        <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>
                <Icon name='filter' />
                Filter by
            </DropdownMenu.SubTrigger>

            <DropdownMenu.SubContent className='w-48'>
                {'picker' in filter && (
                    <DropdownMenu.Item onSelect={() => filter.picker.open(chosen, handleChange)}>
                        <Icon name={filter.picker.icon} />
                        {filter.picker.label}
                    </DropdownMenu.Item>
                )}

                {'options' in filter && filter.options.map(option => (
                    <DropdownMenu.CheckboxItem
                        key={option.value}
                        checked={chosen.includes(option.value)}
                        onCheckedChange={checked => toggle(option.value, checked)}
                        // Stays open, to choose several.
                        onSelect={event => event.preventDefault()}
                    >
                        {option.icon}
                        {option.label}
                    </DropdownMenu.CheckboxItem>
                ))}

                {chosen.length > 0 && (
                    <>
                        <DropdownMenu.Separator />
                        <DropdownMenu.Item onSelect={() => handleChange([])}>
                            <Icon name='cross' />
                            Clear filter
                        </DropdownMenu.Item>
                    </>
                )}
            </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
    )
}



const SKELETON_WIDTHS = ['w-2/5', 'w-3/5', 'w-1/3', 'w-1/2', 'w-1/4']



function SkeletonRows({ columns, count }: { columns: readonly AnyColumn[], count: number }) {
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

    /** What a column can be narrowed to, chosen from its header: a few options, or what a picker selects. */
    export type ColumnFilter<By extends string = string> = OptionsFilter<By> | PickerFilter<By>

    interface OptionsFilter<By extends string> {
        by:      By                             // the request's array of chosen values: empty for any
        options: readonly {
            value: string
            label: string
            icon?: ReactNode
        }[]
    }

    interface PickerFilter<By extends string> {
        by:     By
        picker: {
            label: string
            icon:  IconName
            open:  (chosen: string[], onSelect: (values: string[]) => void) => void
        }
    }

    export interface Column<Request extends ListRequest = ListRequest> {
        label:       string
        className?:  string
        hidden?:     boolean                        // read out only: the column of a row's menu
        sort?:       Request['sort']['by']
        direction?:  Direction                      // of its first click: A to Z unless it says otherwise
        sortLabels?: Record<Direction, string>      // in its header's menu
        filter?:     ColumnFilter<keyof Request & string>   // its header opens a menu: sort by, filter by
    }
}
