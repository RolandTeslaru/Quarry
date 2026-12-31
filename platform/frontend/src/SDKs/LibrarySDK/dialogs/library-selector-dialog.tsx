import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Library } from '@quarry/shared/domain'
import { Empty } from '@/components/Empty'
import { ListView } from '@/components/ListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { matchesSearch } from '@/hooks/useSearch'
import { number } from '@/utils/format'
import { LibrarySDK } from '../sdk'
import { LibraryExplorer, matchesQuery, useLibraryExplorer, type Cwd } from '../ui/LibraryExplorer'

const LIBRARY_SELECTOR_DIALOG_ID = 'library-selector'

// The sidebar's and the content's, one height: their borders make one line across the dialog.
const HEADER = 'h-11 shrink-0 border-b'

export namespace LibrarySelector {

    /** What may be chosen: resource types, or anything. */
    export type Accept = Library.Resource.Type | 'any'

    interface Common {
        /** One type, or several; everything else in the explorer is disabled. Projects and folders still open. */
        accept:      Accept | readonly Accept[]
        /** The folder it opens in; by default, the projects. */
        initialCwd?: Library.Resource.Rid
        /** Stays open under what `onSelect` opens next, to come back to; the caller closes it. */
        keepOpen?:   boolean
        /** It closed, however: after a choice (after `onSelect`), or by Cancel, Escape or the overlay. */
        onClose?:    () => void
    }

    interface Single extends Common {
        multiple?: false
        onSelect:  (resource: Library.Resource.Base) => void
    }

    /** Ticked across folders, then confirmed together. Projects and folders only open: they can't be ticked. */
    interface Multiple extends Common {
        multiple:          true
        initialSelection?: readonly Library.Resource.Rid[]
        /** All that's ticked, in that order: RIDs, so one the user can't see any more isn't lost. */
        onSelect:          (rids: Library.Resource.Rid[]) => void
    }

    export type Options = Single | Multiple
}

const NOUNS: Record<Library.Resource.Type, string> = {
    'project':             'a project',
    'folder':              'a folder',
    'dataset':             'a dataset',
    'mediaset':            'a mediaset',
    'source':              'a source',
    'credential':          'a credential',
    'workspace':           'a code workspace',
    'lineage-exploration': 'a lineage exploration',
    'object-exploration':  'an object exploration',
    'constellation':       'a constellation',
    'dossier':             'a dossier',
    'object-type':         'an object type',
    'link-type':           'a link type',
    'action-type':         'an action type',
    'schedule':            'a schedule',
}

function getTitle(accept: readonly LibrarySelector.Accept[], multiple: boolean): string {
    const [type] = accept

    if (accept.length > 1 || type === 'any')
        return multiple ? 'Select items' : 'Select an item'

    return multiple ? `Select ${NOUNS[type].replace(/^an? /, '')}s` : `Select ${NOUNS[type]}`
}

/**
 * Choose a resource from the Library — the explorer's tree and folder view in
 * a dialog (after PretzelGraph's LibrarySelector). Projects and folders open
 * as you click them; an accepted container is chosen with "Select '<name>'",
 * anything else by clicking it.
 *
 *   LibrarySDK.dialogs.resource.openSelector({ accept: 'folder', onSelect: folder => … })
 *   LibrarySDK.dialogs.resource.openSelector({ accept: 'dataset', multiple: true, onSelect: rids => … })
 */
export function openLibrarySelectorDialog(options: LibrarySelector.Options) {
    DialogSDK.actions.push(LIBRARY_SELECTOR_DIALOG_ID, dialog => (
        <LibrarySelectorDialog dialog={dialog} options={options} />
    ))

    if (!options.onClose)
        return

    const onClose = options.onClose
    const unsubscribe = DialogSDK.subscribe(state => {
        if (state.dialogs.get(LIBRARY_SELECTOR_DIALOG_ID)?.isOpen)
            return

        unsubscribe()
        onClose()
    })
}

interface Props {
    dialog:  DialogSDK.TemplateProps
    options: LibrarySelector.Options
}

function LibrarySelectorDialog({ dialog, options }: Props) {
    const { multiple = false, keepOpen = false } = options

    const accept  = Array.isArray(options.accept) ? options.accept : [options.accept as LibrarySelector.Accept]
    const initial = options.multiple ? options.initialSelection ?? [] : []

    const [cwd, setCwd]       = useState<Cwd>(options.initialCwd ?? null)
    const [ticked, setTicked] = useState<ReadonlySet<Library.Resource.Rid>>(() => new Set(initial))
    const [tab, setTab]       = useState('all')
    const [review, setReview] = useState('')

    const current = LibrarySDK.useStore(state => (cwd ? state.resources[cwd] : undefined))

    const title     = getTitle(accept, multiple)
    const reviewing = tab === 'selected'

    const accepts = (type: Library.Resource.Type) => accept.includes(type) || accept.includes('any')

    // Containers always open — the way to what's inside; only what may be chosen is enabled otherwise.
    const isItemDisabled = (resource: Library.Resource.Base) =>
        !Library.Resource.CONTAINERS.includes(resource.type) && !accepts(resource.type)

    function changeTab(next: string) {
        setTab(next)
        setReview('')
    }

    // Also from the sidebar while reviewing: back to the folder it opens.
    function open(next: Cwd) {
        setCwd(next)
        changeTab('all')
    }

    function toggle(rid: Library.Resource.Rid) {
        const next = new Set(ticked)

        if (!next.delete(rid))
            next.add(rid)

        setTicked(next)
    }

    function close() {
        if (!keepOpen)
            DialogSDK.actions.pop(LIBRARY_SELECTOR_DIALOG_ID)
    }

    function choose(resource: Library.Resource.Base) {
        if (options.multiple) {
            toggle(resource.rid)
            return
        }

        options.onSelect(resource)
        close()
    }

    function confirm() {
        if (options.multiple)
            options.onSelect([...ticked])

        close()
    }

    return (
        <LibraryExplorer.Root
            storageKey='picker'
            cwd={cwd}
            setCwd={open}
            onItemClick={choose}
            isItemDisabled={isItemDisabled}
            ticked={multiple ? ticked : undefined}
        >
            <DialogSDK.SplitTemplate
                {...dialog}
                // The sidebar unpadded: its tree scrolls edge to edge, its padding inside — so the scrollbar sits at the edge.
                className='h-[min(600px,calc(100vh-64px))]'
                sidebarClassName='flex w-64 shrink-0 flex-col gap-0 p-0'
                // The wizards' width, beside the 256px tree; narrower only when the window is.
                contentClassName='w-[min(720px,calc(100vw-256px-32px))] shrink-0'
                sidebarRenderer={() => (
                    <>
                        <div className={cn(HEADER, 'flex items-center px-3')}>
                            <Dialog.Title className='text-sm'>{title}</Dialog.Title>
                        </div>
                        {/* Just the input: Tree.Header is the app sidebar's opaque band, not this translucent one. */}
                        <div className='shrink-0 px-2 pt-2 pb-1'>
                            <LibraryExplorer.Tree.SearchInput />
                        </div>
                        <div className='min-h-0 flex-1 overflow-y-auto'>
                            <LibraryExplorer.Tree className='px-0.5 pb-1' />
                        </div>
                    </>
                )}
            >
                <Dialog.Header className={cn(HEADER, 'justify-center px-2! py-0!')}>
                    <div className='flex items-center justify-end gap-2'>
                        {multiple && (
                            <Tabs.Root value={tab} onValueChange={changeTab} className='mr-auto shrink-0'>
                                <Tabs.List variant='underline' aria-label='Items' className='px-1'>
                                    <Tabs.Trigger value='all' className='h-11'>All</Tabs.Trigger>
                                    <Tabs.Trigger value='selected' className='h-11 tabular-nums'>
                                        Selected ({number(ticked.size)})
                                    </Tabs.Trigger>
                                </Tabs.List>
                            </Tabs.Root>
                        )}

                        {reviewing ? (
                            <>
                                <Button size='sm' disabled={ticked.size === 0} onClick={() => setTicked(new Set())}>
                                    Remove all
                                </Button>
                                <SearchInput
                                    shape='input'
                                    size='sm'
                                    wrapperClassName='w-48'
                                    aria-label='Search selected'
                                    placeholder='Search selected…'
                                    onSearch={setReview}
                                />
                            </>
                        ) : (
                            <>
                                {multiple && <SelectionMenu ticked={ticked} onChange={setTicked} />}
                                <LibraryExplorer.View.ViewOptions />
                                <LibraryExplorer.View.SearchInput className='w-48' />
                                <LibraryExplorer.View.CreateBtn />
                            </>
                        )}
                    </div>
                    <Dialog.Description className='sr-only'>
                        Open projects and folders to find what you need, then choose it.
                    </Dialog.Description>
                </Dialog.Header>

                {!reviewing && <LibraryExplorer.View.Breadcrumbs className='px-2 pt-1' />}

                <Dialog.Body className='flex-1'>
                    {reviewing
                        ? <SelectedItems rids={[...ticked]} search={review} onRemove={toggle} />
                        : <LibraryExplorer.View />}
                </Dialog.Body>

                <Dialog.Footer className='p-2!'>
                    <Dialog.Cancel>Cancel</Dialog.Cancel>
                    {multiple && (
                        <Dialog.Action
                            intent='primary'
                            // Nothing left of a selection is a choice too.
                            disabled={ticked.size === 0 && initial.length === 0}
                            onClick={confirm}
                        >
                            Select ({number(ticked.size)})
                        </Dialog.Action>
                    )}
                    {!multiple && current && accepts(current.type) && (
                        <Dialog.Action intent='primary' icon='folder-open' onClick={() => choose(current)}>
                            Select “{current.name}”
                        </Dialog.Action>
                    )}
                </Dialog.Footer>
            </DialogSDK.SplitTemplate>
        </LibraryExplorer.Root>
    )
}

interface SelectionMenuProps {
    ticked:   ReadonlySet<Library.Resource.Rid>
    onChange: (ticked: ReadonlySet<Library.Resource.Rid>) => void
}

/** Ticks or unticks all the open folder shows that can be chosen; its subfolders' items and other folders' stay as they are. */
function SelectionMenu({ ticked, onChange }: SelectionMenuProps) {
    const { cwd, searchQuery, isItemDisabled } = useLibraryExplorer()

    const [children] = LibrarySDK.useWith(
        state => (cwd ? LibrarySDK.selectors.children(state, cwd) : []),
        query => (cwd ? [query.resource.listChildren(cwd)] : []),
    )

    const rids = children
        .filter(resource => !Library.Resource.CONTAINERS.includes(resource.type))
        .filter(resource => !isItemDisabled?.(resource))
        .filter(resource => matchesQuery(resource, searchQuery))
        .map(resource => resource.rid)

    const tickedHere = rids.filter(rid => ticked.has(rid)).length

    function unselectAll() {
        const next = new Set(ticked)

        for (const rid of rids)
            next.delete(rid)

        onChange(next)
    }

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button
                    size='sm'
                    icon='select'
                    endIcon='caret-down'
                    aria-label='Selection options'
                    disabled={rids.length === 0}
                />
            </DropdownMenu.Trigger>

            <DropdownMenu.Content align='start' className='min-w-36'>
                <DropdownMenu.Item
                    disabled={tickedHere === rids.length}
                    onSelect={() => onChange(new Set([...ticked, ...rids]))}
                >
                    Select all
                </DropdownMenu.Item>
                <DropdownMenu.Item disabled={tickedHere === 0} onSelect={unselectAll}>
                    Unselect all
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}

interface SelectedItemsProps {
    rids:     Library.Resource.Rid[]
    search:   string
    onRemove: (rid: Library.Resource.Rid) => void
}

/** What's ticked, wherever it is: most of it in folders already left. */
function SelectedItems({ rids, search, onRemove }: SelectedItemsProps) {
    const resources = LibrarySDK.useStore(state => state.resources)

    if (rids.length === 0)
        return (
            <Empty
                icon='select'
                title='Nothing selected'
                description='Select items in the All tab to see them here.'
            />
        )

    const matching = rids.filter(rid => matchesSearch(resources[rid]?.name ?? '', search))

    if (matching.length === 0)
        return <p className='type-secondary'>Nothing matches “{search}”.</p>

    return (
        <ListView.Root onCard aria-label='Selected items'>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-72'>Location</ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {matching.map(rid => <SelectedItem key={rid} rid={rid} onRemove={() => onRemove(rid)} />)}
            </ListView.Body>
        </ListView.Root>
    )
}

interface SelectedItemProps {
    rid:      Library.Resource.Rid
    onRemove: () => void
}

function SelectedItem({ rid, onRemove }: SelectedItemProps) {
    const [path, [pathRequest]] = LibrarySDK.useWith(
        state => LibrarySDK.selectors.path(state, rid),
        query => [query.resource.getPath(rid)],
    )

    const resource = path.at(-1)
    const name     = resource?.name ?? (pathRequest.isPending ? '…' : 'Hidden item')
    const location = path.slice(0, -1).map(ancestor => ancestor.name).join(' / ')

    return (
        <ListView.Row onClick={onRemove}>
            <ListView.Cell>
                <span className='flex min-w-0 items-center gap-2'>
                    <Checkbox
                        checked
                        aria-label={`Unselect ${name}`}
                        onClick={event => event.stopPropagation()}
                        onCheckedChange={onRemove}
                    />
                    {resource && <ResourceIcon type={resource.type} size='sm' />}
                    <span className='truncate'>{name}</span>
                </span>
            </ListView.Cell>
            <ListView.Cell secondary title={location}>{location}</ListView.Cell>
        </ListView.Row>
    )
}
