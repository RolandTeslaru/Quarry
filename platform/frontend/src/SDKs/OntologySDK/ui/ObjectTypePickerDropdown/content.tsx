import { use, useState } from 'react'
import type { InfiniteData } from '@tanstack/react-query'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Command } from '@quarry/standard-ui/foundations/command'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon } from '@quarry/standard-ui/icons'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'
import { matchesSearch } from '@/hooks/useSearch'
import { number } from '@/utils/format'
import { OntologySDK } from '../../sdk'
import { InitializationStatus } from '../InitializationStatus'
import { ObjectTypeIcon } from '../OntologyIcons'
import { PickerContext } from './context'
import { Preview } from './preview'

type Meta = Ontology.ObjectType.Meta
type Rid  = Ontology.ObjectType.Rid
type Page = Ontology.API.ObjectType.List.Response

const SEARCH_DELAY = 200
const PAGE_SIZE    = 25



export function Content() {

    const { multiple, tab } = use(PickerContext)

    return (
        <>
            {/* Each tab starts with an empty search, at the top. */}
            <TypeList key={tab} />

            {multiple && <Footer />}
        </>
    )
}



function Footer() {

    const { tab, chosen, changed, changeNotice, onTabChange, onApply, onCancel } = use(PickerContext)

    return (
        <footer className='flex h-11 shrink-0 items-center gap-2 border-t px-2'>
            <Tabs.Root value={tab} onValueChange={onTabChange} className='shrink-0'>
                <Tabs.List variant='underline' aria-label='Object types to show' className='px-1'>
                    <Tabs.Trigger value='all' className='h-11'>All</Tabs.Trigger>
                    <Tabs.Trigger value='selected' className='h-11 tabular-nums'>
                        Selected ({number(chosen.length)})
                    </Tabs.Trigger>
                </Tabs.List>
            </Tabs.Root>

            <span className='min-w-0 flex-1 type-secondary'>{changed && changeNotice}</span>

            <Button size='sm' variant='minimal' onClick={onCancel}>Cancel</Button>
            <Button size='sm' intent='primary' disabled={!changed} onClick={onApply}>Apply</Button>
        </footer>
    )
}



// A searchable list of object types, beside a preview of the active one.
function TypeList() {

    const { multiple, tab, chosen, include = () => true } = use(PickerContext)

    const isOnSelectedTab = tab === 'selected'

    const [initial]           = useState(chosen)
    const [search, setSearch] = useState('')
    const [active, setActive] = useState('')        // the highlighted type's RID

    const request = Pagination.useScroll(
        offset => OntologySDK.query.objectType.list({ searchText: search, limit: PAGE_SIZE, offset }),
        { enabled: !isOnSelectedTab },
    )

    // What's selected may be on a page that hasn't loaded, so it's fetched by itself.
    const [, [selected]] = OntologySDK.useWith(
        () => null,
        query => [{
            ...query.objectType.meta.getMany(initial),
            enabled: isOnSelectedTab && initial.length > 0,
        }],
    )

    let types = getLoadedTypes(request.data, include)

    if (isOnSelectedTab)
        types = getSelectedTypes(selected.data, chosen, search)

    // With nothing highlighted, the first result is, so Enter picks it.
    function handleSearch(text: string) {
        setSearch(text.trim())
        setActive('')
    }

    let isLoaded = request.isSuccess && !request.hasNextPage

    if (isOnSelectedTab)
        isLoaded = !selected.isLoading && !selected.isError

    let emptyText = 'No object types match.'

    if (isOnSelectedTab && !chosen.length)
        emptyText = 'Nothing selected yet.'

    const skeleton = (
        <ListView.Skeleton striped={false} count={6} iconClassName='size-5'
            aria-label='Loading object types'
            checkbox={multiple}
        />
    )

    const rows = types.map(type => <TypeRow key={type.rid} type={type} />)

    return (
        <Command.Root value={active} onValueChange={setActive} className='flex min-h-0 flex-1 flex-col'>
            <SearchInput autoFocus size='sm' variant='ghost-no-focus' wrapperClassName='mx-1 my-1.5 shrink-0'
                aria-label='Search object types' placeholder='Search object types…' delay={SEARCH_DELAY}
                onSearch={handleSearch}
            />

            <div className='grid min-h-0 flex-1 grid-cols-2 overflow-hidden rounded-b-lg border-t'>
                <Command.List key={search} label='Object types' aria-multiselectable={multiple}
                    className='overflow-y-auto border-r p-1.5'
                >
                    {!isOnSelectedTab && (
                        <Pagination.QueryResult request={request} skeleton={skeleton}>
                            {() => rows}
                        </Pagination.QueryResult>
                    )}

                    {isOnSelectedTab && (
                        <>
                            {selected.isLoading && skeleton}
                            <ErrorNotice error={selected.error} />
                            {rows}
                        </>
                    )}

                    {isLoaded && !types.length && <p className='p-1.5 type-secondary'>{emptyText}</p>}
                </Command.List>

                {active && <Preview rid={active as Rid} />}
                {!active && <div className='bg-muted/30' />}
            </div>
        </Command.Root>
    )
}



interface TypeRowProps {
    type: Meta
}



function TypeRow({ type }: TypeRowProps) {

    const { multiple, chosen, onChoose } = use(PickerContext)

    const { rid, name, ui, initialization } = type

    const checked = chosen.includes(rid)

    return (
        <Command.Item value={rid} aria-checked={checked} onSelect={() => onChoose(rid)}>
            {/* Only shows the state: the whole row is what's clicked. */}
            {multiple && (
                <Checkbox aria-hidden tabIndex={-1} className='pointer-events-none' checked={checked} />
            )}

            <ObjectTypeIcon ui={ui} size={20} />
            <span className='min-w-0 flex-1 truncate'>{name}</span>
            <InitializationStatus status={initialization} />

            {!multiple && checked && <Icon name='tick' size={14} className='shrink-0 text-primary' />}
        </Command.Item>
    )
}



// The All tab: every page so far. The server has searched and sorted them.
function getLoadedTypes(data: InfiniteData<Page> | undefined, include: (rid: Rid) => boolean): Meta[] {

    if (!data)
        return []

    return data.pages
        .flatMap(page => page.objectTypes)
        .filter(type => include(type.rid))
}



// The Selected tab: what's still ticked.
function getSelectedTypes(data: Record<Rid, Meta> | undefined, chosen: Rid[], search: string): Meta[] {

    if (!data)
        return []

    return Object.values(data)
        .filter(type => chosen.includes(type.rid))
        .filter(type => matchesSearch(`${type.name} ${type.apiName}`, search))
        .sort((a, b) => a.name.localeCompare(b.name))
}
