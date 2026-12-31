import { useState } from 'react'
import type { Mediaset } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { MediasetsSDK } from '../sdk'
import { MediaGallery } from '../ui/MediaGallery'
import { MediaPagePicker } from '../ui/MediaPagePicker'

export interface ItemSelection {
    item: Mediaset.Item
    // Null: the whole file.
    page: Mediaset.Item.Page | null
}

interface Options {
    mediaset:     Pick<Mediaset, 'rid' | 'name'>
    actionLabel?: string
    onSelect:     (selection: ItemSelection) => void
}

interface Props {
    dialog:  DialogSDK.TemplateProps
    options: Options
}

const SIDEBAR = `min-w-0 shrink-0 gap-0 overflow-hidden p-0
    transition-[filter,width]! duration-200! ease-out! motion-reduce:transition-none!`



export function openItemSelectorDialog(options: Options) {
    DialogSDK.actions.push('select-media-item', dialog => (
        <ItemSelectorDialog options={options} dialog={dialog} />
    ))
}



function ItemSelectorDialog({ dialog, options }: Props) {

    const { mediaset, actionLabel = 'Select', onSelect } = options

    const [selection, setSelection] = useState<ItemSelection | null>(null)
    const [search, setSearch]       = useState('')
    const [layout, setLayout]       = useState<'grid' | 'list'>('grid')

    function selectItem(item: Mediaset.Item) {
        setSelection({
            item,
            page: item.metadata.mimeType === 'application/pdf' ? 1 : null,
        })
    }

    function confirm() {
        if (!selection)
            return

        onSelect(selection)
        DialogSDK.actions.pop(dialog.entry.dialogId)
    }

    return (
        <DialogSDK.TripleSplitTemplate
            {...dialog}
            className='h-[min(44rem,calc(100dvh-4rem))] w-max [--panel-width:min(22rem,27vw)]'
            leftSidebarClassName='hidden'
            contentClassName={cn(
                'w-[52rem] max-w-[calc(100vw-2rem-var(--panel-width))] flex-none gap-0 rounded-l-xl border-l p-0',
                !selection && 'rounded-r-xl border-r',
            )}
            rightSidebarClassName={cn(SIDEBAR, selection ? 'w-(--panel-width)' : 'w-0 border-0')}
            leftSidebarRenderer={() => null}
            rightSidebarRenderer={() => (
                <div inert={!selection} className='flex h-full w-(--panel-width) flex-col'>
                    {selection && (
                        <MediaPagePicker
                            key={selection.item.rid}
                            item={selection.item}
                            page={selection.page}
                            onPageChange={page => setSelection({ item: selection.item, page })}
                        />
                    )}
                </div>
            )}
        >
            <Dialog.Header className='border-b px-2! py-0!'>
                <div className='flex h-11 items-center gap-2'>
                    <Dialog.Title className='min-w-0 flex-1 truncate px-1 text-sm font-medium'>{mediaset.name}</Dialog.Title>
                    <Button
                        size='icon-sm'
                        variant='minimal'
                        icon='grid-view'
                        active={layout === 'grid'}
                        aria-pressed={layout === 'grid'}
                        aria-label='Gallery view'
                        onClick={() => setLayout('grid')}
                    />
                    <Button
                        size='icon-sm'
                        variant='minimal'
                        icon='th-list'
                        active={layout === 'list'}
                        aria-pressed={layout === 'list'}
                        aria-label='List view'
                        onClick={() => setLayout('list')}
                    />
                    <SearchInput
                        autoFocus
                        shape='input'
                        size='sm'
                        wrapperClassName='w-48 min-w-0'
                        aria-label='Search files'
                        placeholder='Search files…'
                        onSearch={setSearch}
                    />
                </div>
                <Dialog.Description className='sr-only'>
                    Choose a file, and a page if it has them.
                </Dialog.Description>
            </Dialog.Header>

            <Dialog.Body className='flex-1'>
                <MediasetItems
                    rid={mediaset.rid}
                    search={search}
                    layout={layout}
                    selected={selection?.item.rid}
                    onSelect={selectItem}
                />
            </Dialog.Body>

            <Dialog.Footer className='border-t p-2!'>
                <Dialog.Cancel>Cancel</Dialog.Cancel>
                <Dialog.Action intent='primary' disabled={!selection} onClick={confirm}>
                    {actionLabel}
                </Dialog.Action>
            </Dialog.Footer>
        </DialogSDK.TripleSplitTemplate>
    )
}

interface MediasetItemsProps {
    rid:      Mediaset.Rid
    search:   string
    layout:   'grid' | 'list'
    selected: Mediaset.Item.Rid | undefined
    onSelect: (item: Mediaset.Item) => void
}



function MediasetItems({ rid, search, layout, selected, onSelect }: MediasetItemsProps) {

    const [, [request]] = MediasetsSDK.useWith(
        () => null,
        query => [query.mediaset.getVersion(rid)],
    )

    if (request.isPending)
        return <Skeleton className='h-60' aria-label='Loading files' />

    if (request.isError)
        return <ErrorNotice error={request.error} />

    const filter = search.trim().toLowerCase()
    const files  = request.data.version.items
    const items  = files.filter(item => item.logicalPath.toLowerCase().includes(filter))

    if (files.length === 0)
        return <Empty icon='media' title='No media yet' description='Upload files to this mediaset first.' />

    if (items.length === 0)
        return <Empty icon='search' title='No matching files' description='Try another name.' />

    return (
        <MediaGallery
            items={items}
            layout={layout}
            selected={selected}
            onSelect={onSelect}
            onPreview={index => MediasetsSDK.dialogs.item.openPreview({ items, index })}
        />
    )
}
