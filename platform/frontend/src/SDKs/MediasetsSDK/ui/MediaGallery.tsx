import type { KeyboardEvent } from 'react'
import type { Mediaset } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ListView } from '@/components/ListView'
import { fileSize } from '@/utils/format'
import { MediaThumbnail } from './MediaThumbnail'

interface Props {
    items:     Mediaset.Item[]
    layout:    'grid' | 'list'
    selected:  Mediaset.Item.Rid | undefined
    onSelect:  (item: Mediaset.Item) => void
    onPreview: (index: number) => void
}



export function MediaGallery({ items, layout, selected, onSelect, onPreview }: Props) {

    function onKeyDown(event: KeyboardEvent, index: number) {
        if (event.key === 'Enter') {
            event.preventDefault()
            onPreview(index)
        }
    }

    if (layout === 'list') {
        return (
            <ListView.Root>
                <ListView.Header>
                    <ListView.Column>Name</ListView.Column>
                    <ListView.Column className='w-24'>Format</ListView.Column>
                    <ListView.Column className='w-24'>Size</ListView.Column>
                    <ListView.Column className='w-24'>Version</ListView.Column>
                </ListView.Header>
                <ListView.Body>
                    {items.map((item, index) => (
                        <ListView.Row
                            key={item.rid}
                            tabIndex={0}
                            aria-selected={selected === item.rid}
                            className='aria-selected:[&>td]:bg-highlight!'
                            onClick={() => onSelect(item)}
                            onKeyDown={event => onKeyDown(event, index)}
                        >
                            <ListView.Cell>
                                <span className='flex min-w-0 items-center gap-3'>
                                    <MediaThumbnail item={item} size={128} className='size-8 shrink-0' />
                                    <span className='truncate'>{item.logicalPath}</span>
                                </span>
                            </ListView.Cell>
                            <ListView.Cell secondary>{item.format.toUpperCase()}</ListView.Cell>
                            <ListView.Cell secondary>{fileSize(item.bytes)}</ListView.Cell>
                            <ListView.Cell secondary>{item.sequence}</ListView.Cell>
                        </ListView.Row>
                    ))}
                </ListView.Body>
            </ListView.Root>
        )
    }

    return (
        <div className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,180px),1fr))] gap-x-4 gap-y-6'>
            {items.map((item, index) => (
                <div key={item.rid} className='group relative min-w-0'>
                    <button
                        type='button'
                        title={item.logicalPath}
                        aria-pressed={selected === item.rid}
                        className={cn(
                            'flex w-full cursor-pointer flex-col items-center gap-3 rounded-md p-3 outline-none',
                            'hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                            'aria-pressed:bg-highlight aria-pressed:ring-1 aria-pressed:ring-primary',
                        )}
                        onClick={() => onSelect(item)}
                        onKeyDown={event => onKeyDown(event, index)}
                    >
                        <MediaThumbnail item={item} size={512} className='aspect-[4/5] max-h-60 w-full' />
                        <span className='type-body line-clamp-2 w-full [overflow-wrap:anywhere]'>
                            {item.logicalPath}
                        </span>
                    </button>

                    <Button
                        size='icon-sm'
                        icon='zoom-in'
                        className='absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                        aria-label={`Preview ${item.logicalPath}`}
                        onClick={() => onPreview(index)}
                    />
                </div>
            ))}
        </div>
    )
}
