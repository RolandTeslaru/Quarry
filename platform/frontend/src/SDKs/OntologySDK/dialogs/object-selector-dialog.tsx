import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { cn } from '@quarry/standard-ui/utils/cn'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Pagination } from '@/components/Pagination'
import { ViewOptions } from '@/components/ViewOptions'
import { useViewOptions } from '@/hooks/useViewOptions'
import { number } from '@/utils/format'
import { IndexationNotice } from '../ui/IndexationStatus'
import { Filters } from '../ui/ObjectSearch/Filters'
import { ObjectChoices, ObjectChoicesSkeleton } from '../ui/ObjectSearch/ObjectChoices'
import { ObjectInspector } from '../ui/ObjectSearch/ObjectInspector'
import { TypeOptions } from '../ui/ObjectSearch/TypeOptions'
import { useObjectSearch } from '../ui/ObjectSearch/useObjectSearch'
import { getSelectionPage, useObjectSelection } from '../ui/ObjectSearch/useObjectSelection'

import Instance    = Ontology.Object.Instance
import Reference   = Ontology.Object.Reference
import Quicksearch = Ontology.Quicksearch

const SIDEBAR = `min-w-0 shrink-0 overflow-hidden p-0
    transition-[filter,width]! duration-200! ease-out! motion-reduce:transition-none!`

const INITIAL_SEARCH: Quicksearch.Request = {
    text:    '',
    filters: [],
    page:    FIRST_PAGE,
}

interface SingleSelection {
    multiple:          false
    initialSelection?: Instance | null
    onSelect:          (object: Instance) => void
}

interface MultipleSelection {
    multiple?:         true
    initialSelection?: readonly Instance[]
    onSelect:          (objects: Instance[]) => void
}

type Options = (SingleSelection | MultipleSelection) & {
    actionLabel?: string
    filters?:     Quicksearch.Filter[]
}

interface Props {
    dialog:  DialogSDK.TemplateProps
    options: Options
}



export function openObjectSelectorDialog(options: Options) {
    DialogSDK.actions.push('select-objects', dialog => (
        <ObjectSelectorDialog options={options} dialog={dialog} />
    ))
}



function ObjectSelectorDialog({ dialog, options }: Props) {

    const multiple    = options.multiple !== false
    const title       = multiple ? 'Select objects' : 'Select object'
    const actionLabel = options.actionLabel ?? title
    const locked      = options.filters ?? []

    let initial: readonly Instance[] = []

    if (options.multiple === false) {
        if (options.initialSelection)
            initial = [options.initialSelection]
    } else {
        initial = options.initialSelection ?? []
    }

    const [searchAll, setSearchAll] = useState<Quicksearch.Request>({
        ...INITIAL_SEARCH,
        filters: locked,
    })

    const [tab, setTab]                   = useState('all')
    const [review, setReview]             = useState(INITIAL_SEARCH)
    const [detailsOpen, setDetailsOpen]   = useState(false)
    const [inspectedKey, setInspectedKey] = useState<string | null>(null)

    const view    = useViewOptions('quarry.ontology.object-selector', 'list')
    const objects = useObjectSelection(searchAll, initial, multiple)

    const { results, types, selection, selected } = useObjectSearch(searchAll, locked[0])

    const reviewing      = tab === 'selected'
    const showingFilters = !reviewing && searchAll.filters.length > 0
    const request        = reviewing ? review : searchAll
    const setRequest     = reviewing ? setReview : setSearchAll

    const loadingTypes = results.isPending || types.isLoading || selection.isLoading
    const loading      = loadingTypes || results.isPlaceholderData
    const error        = results.error ?? types.error ?? selection.error
    const data         = loading || error ? undefined : results.data

    const selectionPage = reviewing ? getSelectionPage(objects.chosen, review) : undefined
    const page          = selectionPage ?? data

    const byKey: Record<string, Instance> = {}

    if (page)
        for (const item of page.items)
            byKey[Reference.getKey(item.object)] = item

    const inspected = inspectedKey ? byKey[inspectedKey] : null

    function changeTab(value: string) {
        setTab(value)
        setReview(INITIAL_SEARCH)
    }

    function inspect(item: Instance) {
        if (!multiple)
            objects.choose([item], true)

        setInspectedKey(Reference.getKey(item.object))
        setDetailsOpen(true)
    }

    function search(text: string) {
        setRequest(previous => ({
            ...previous,
            text,
            page: FIRST_PAGE,
        }))
    }

    function filter(filters: Quicksearch.Filter[]) {
        setRequest(previous => ({
            ...previous,
            filters,
            page: FIRST_PAGE,
        }))
    }

    function paginate(offset: number) {
        setRequest(previous => ({
            ...previous,
            page: {
                ...FIRST_PAGE,
                offset,
            },
        }))
    }

    function retry() {
        if (results.isError)
            void results.refetch()

        if (types.isError)
            void types.refetch()

        if (selection.isError)
            void selection.refetch()
    }

    function confirm() {
        const items = [...objects.chosen.values()]

        if (options.multiple === false)
            options.onSelect(items[0])
        else
            options.onSelect(items)

        DialogSDK.actions.pop(dialog.entry.dialogId)
    }

    const canConfirm = objects.chosen.size > 0 || (multiple && initial.length > 0)

    return (
        <DialogSDK.TripleSplitTemplate
            {...dialog}
            className='h-[min(40rem,calc(100dvh-4rem))] w-max [--panel-width:min(21rem,27vw)]'
            leftSidebarClassName={cn(
                SIDEBAR,
                'gap-0',
                showingFilters ? 'w-(--panel-width)' : 'w-[min(17rem,24vw)]',
            )}
            contentClassName={cn(
                '@container w-[58rem] max-w-[calc(100vw-2rem-2*var(--panel-width))] flex-none gap-0 p-0',
                !detailsOpen && 'rounded-r-xl border-r',
            )}
            rightSidebarClassName={cn(SIDEBAR, detailsOpen ? 'w-(--panel-width)' : 'w-0 border-0')}
            leftSidebarRenderer={() => (
                <>
                    <div className={cn('flex min-h-0 flex-1 flex-col', reviewing && 'hidden')}>
                        <Filters
                            side='left'
                            request={searchAll}
                            lockedCount={locked.length}
                            types={types.data}
                            objectType={selection.data}
                            loading={loadingTypes}
                            onChange={filter}
                        />
                    </div>
                    {reviewing && (
                        <TypeOptions
                            searchable
                            request={review}
                            types={types.data}
                            loading={types.isLoading}
                            onChange={filter}
                        />
                    )}
                </>
            )}
            rightSidebarRenderer={() => (
                <div inert={!detailsOpen} className='flex h-full w-(--panel-width) flex-col'>
                    <ObjectInspector item={inspected ?? null} />
                </div>
            )}
        >
            <Dialog.Header className='border-b px-2! py-0!'>
                <Dialog.Title className='sr-only'>{title}</Dialog.Title>
                <div className='flex items-center gap-3
                    @max-[32rem]:flex-col @max-[32rem]:items-stretch @max-[32rem]:gap-0'>
                    {multiple ? (
                        <Tabs.Root value={tab} onValueChange={changeTab} className='shrink-0'>
                            <Tabs.List variant='underline' aria-label='Objects' className='px-1'>
                                <Tabs.Trigger value='all' className='h-11'>All</Tabs.Trigger>
                                <Tabs.Trigger value='selected' className='h-11 tabular-nums'>
                                    Selected ({number(objects.chosen.size)})
                                </Tabs.Trigger>
                            </Tabs.List>
                        </Tabs.Root>
                    ) : (
                        <h3 className='flex h-11 shrink-0 items-center px-1 text-sm font-medium'>{title}</h3>
                    )}

                    <div className='flex min-w-0 flex-1 items-center justify-end gap-2 @max-[32rem]:py-2'>
                        {multiple && (
                            <SelectionMenu objects={objects} data={data} reviewing={reviewing} />
                        )}
                        <ViewOptions {...view} />
                        <SearchInput
                            key={tab}
                            autoFocus={!reviewing}
                            defaultValue={request.text}
                            shape='input'
                            size='sm'
                            wrapperClassName='w-48 min-w-0 @max-[32rem]:flex-1'
                            aria-label={reviewing ? 'Search selected objects' : 'Search objects'}
                            placeholder={reviewing ? 'Search selected…' : 'Search objects…'}
                            maxLength={512}
                            onSearch={search}
                        />
                        <Button
                            variant='minimal'
                            active={detailsOpen}
                            icon='panel-stats'
                            aria-label={detailsOpen ? 'Hide object details' : 'Show object details'}
                            aria-pressed={detailsOpen}
                            onClick={() => setDetailsOpen(open => !open)}
                        />
                    </div>
                </div>
                <Dialog.Description className='sr-only'>
                    Click an object to inspect its properties.
                </Dialog.Description>
                {!reviewing && selected && (
                    <IndexationNotice objectTypeRid={selected} />
                )}
            </Dialog.Header>

            <Dialog.Body key={JSON.stringify([tab, request])} className='flex-1'>
                {!reviewing && error && (
                    <div className='flex flex-col items-start gap-2 p-2'>
                        <ErrorNotice error={error} />
                        <Button size='sm' icon='refresh' onClick={retry}>Retry</Button>
                    </div>
                )}

                <ErrorNotice error={objects.error} />
                {!reviewing && loading && !error && (
                    <ObjectChoicesSkeleton
                        count={request.page.limit}
                        showAs={view.showAs}
                        size={view.viewSize}
                    />
                )}

                {reviewing && !objects.chosen.size ? (
                    <Empty
                        icon='select'
                        title='No objects selected'
                        description='Select objects in the All tab to see them here.'
                    />
                ) : page && (
                    <ObjectChoices
                        multiple={multiple}
                        showAs={view.showAs}
                        size={view.viewSize}
                        items={page.items}
                        types={types.data}
                        chosen={objects.chosen}
                        active={inspectedKey}
                        onInspect={inspect}
                        disabled={objects.pending}
                        onChange={objects.choose}
                    />
                )}
            </Dialog.Body>

            <Dialog.Footer className='grid grid-cols-[1fr_auto_1fr] items-center border-t p-2!
                @max-[32rem]:grid-cols-[1fr_auto]'>
                {objects.pending && (
                    <div className='flex items-center gap-2'>
                        <span role='status' className='type-secondary tabular-nums'>
                            {number(objects.loaded)} loaded…
                        </span>
                        <Button size='xs' onClick={objects.cancel}>Stop</Button>
                    </div>
                )}

                {(page || results.isPlaceholderData) && !objects.pending && (
                    <Pagination
                        className='col-start-2 gap-1 border-0 py-0 @max-[32rem]:col-start-1 @max-[32rem]:justify-start'
                        limit={request.page.limit}
                        offset={selectionPage?.offset ?? request.page.offset}
                        nextOffset={page?.nextOffset}
                        onPage={paginate}
                    />
                )}

                <div className='col-start-3 flex items-center justify-end gap-2 @max-[32rem]:col-start-2'>
                    <Dialog.Cancel>Cancel</Dialog.Cancel>
                    <Dialog.Action intent='primary' disabled={objects.pending || !canConfirm} onClick={confirm}>
                        {actionLabel}
                    </Dialog.Action>
                </div>
            </Dialog.Footer>
        </DialogSDK.TripleSplitTemplate>
    )
}


interface SelectionMenuProps {
    objects:   ReturnType<typeof useObjectSelection>
    data:      Quicksearch.Response | undefined
    reviewing: boolean
}



function SelectionMenu({ objects, data, reviewing }: SelectionMenuProps) {

    if (reviewing)
        return (
            <Button size='sm' disabled={objects.pending || !objects.chosen.size} onClick={objects.clear}>
                Remove all
            </Button>
        )

    const selectedOnPage = data?.items.filter(item => objects.chosen.has(Reference.getKey(item.object))).length

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button
                    size='sm'
                    icon='select'
                    endIcon='caret-down'
                    aria-label='Selection options'
                    disabled={!data?.items.length || objects.pending}
                />
            </DropdownMenu.Trigger>

            {data && (
                <DropdownMenu.Content align='start' className='min-w-36'>
                    <DropdownMenu.Item onSelect={() => objects.selectAll(data)}>
                        Select all
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                        disabled={selectedOnPage === data.items.length}
                        onSelect={() => objects.choose(data.items, true)}
                    >
                        Select page
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                        disabled={selectedOnPage === 0}
                        onSelect={() => objects.choose(data.items, false)}
                    >
                        Unselect page
                    </DropdownMenu.Item>
                </DropdownMenu.Content>
            )}
        </DropdownMenu.Root>
    )
}
