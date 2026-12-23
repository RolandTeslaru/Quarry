import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import type { Dossier, Mediaset } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { MediaFileIcon } from '@/SDKs/MediasetsSDK/ui/MediaThumbnail'
import { useObjectUrl } from '@/SDKs/MediasetsSDK/ui/useObjectUrl'
import { useMentions } from '../mentions/MentionsProvider'

type Figure = Dossier.Document.Figure.Media

interface PictureProps {
    item: Mediaset.Item
    page: Mediaset.Item.Page | null
}

export const MediaFigure = Node.create({
    name:      'mediaFigure',
    group:     'block',
    content:   'caption',
    isolating: true,
    draggable: true,

    addAttributes() {
        return {
            itemRid: {
                parseHTML:  element => element.getAttribute('data-item-rid'),
                renderHTML: ({ itemRid }) => ({ 'data-item-rid': itemRid }),
            },
            page: {
                default:    null,
                parseHTML:  element => Number(element.getAttribute('data-page')) || null,
                renderHTML: ({ page }) => ({ 'data-page': page }),
            },
        }
    },

    parseHTML() {
        return [{ tag: 'figure[data-media-figure]' }]
    },

    renderHTML({ HTMLAttributes }) {
        return ['figure', mergeAttributes({ 'data-media-figure': '' }, HTMLAttributes), 0]
    },

    addNodeView() {
        return ReactNodeViewRenderer(MediaFigureView)
    },
})



// Captioned with its file's name, for the author to change: `Filings/Annual filing.pdf` → "Annual filing, p. 3".
export function createMediaFigure(item: Mediaset.Item, page: Mediaset.Item.Page | null): Figure {

    const filename = item.logicalPath.split('/').at(-1)!
    const name     = filename.replace(/\.[^.]+$/, '') || filename

    return {
        type:    'mediaFigure',
        attrs:   {
            itemRid: item.rid,
            page,
        },
        content: [{
            type:    'caption',
            content: [{
                type: 'text',
                text: page === null ? name : `${name}, p. ${page}`,
            }],
        }],
    }
}



function MediaFigureView({ node, editor, getPos, selected }: NodeViewProps) {

    const { media } = useMentions()

    const { itemRid, page } = node.attrs as Figure['attrs']

    const item    = media.data?.[itemRid]
    const loading = media.isPending || media.isPlaceholderData

    function open() {
        if (item)
            MediasetsSDK.dialogs.item.openPreview({
                items: [item],
                index: 0,
                page:  page ?? undefined,
            })
    }

    // Selected to move or delete it while writing, opened while reading.
    function click() {

        const position = getPos()

        if (!editor.isEditable)
            open()
        else if (position !== undefined)
            editor.commands.setNodeSelection(position)
    }

    return (
        <NodeViewWrapper as='figure' className='my-4 flex flex-col items-center gap-2'>
            <div
                contentEditable={false}
                data-drag-handle
                className={cn('group relative flex w-full justify-center rounded', selected && 'ring-2 ring-primary/50')}
                onClick={click}
            >
                {item && (
                    <>
                        <Picture item={item} page={page} />
                        <Button
                            size='icon-sm'
                            icon='zoom-in'
                            className='absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                            aria-label={`Open ${item.logicalPath}`}
                            onClick={event => {
                                event.stopPropagation()
                                open()
                            }}
                        />
                    </>
                )}

                {!item && loading && <Skeleton className='h-80 w-full' aria-label='Loading figure' />}

                {!item && !loading && (
                    <p className='type-secondary w-full rounded bg-muted p-6 text-center'>
                        {media.isError ? 'Couldn’t load this figure' : 'Unavailable. It was deleted, or you don’t have access to it.'}
                    </p>
                )}
            </div>

            <NodeViewContent className='w-full text-center text-sm text-muted-foreground' />
        </NodeViewWrapper>
    )
}



function Picture({ item, page }: PictureProps) {

    const [, [request]] = MediasetsSDK.useWith(
        () => null,
        query => [query.thumbnail(item.rid, 1600, page ?? 1)],
    )

    const url = useObjectUrl(request.data)

    if (request.isPending || (request.data && !url))
        return <Skeleton className='h-80 w-full' aria-label='Loading figure' />

    if (!url)
        return <div className='rounded bg-muted p-8'><MediaFileIcon item={item} /></div>

    return (
        <img
            src={url}
            alt=''
            draggable={false}
            className='max-h-[52rem] max-w-full rounded object-contain shadow-sm ring-1 ring-border'
        />
    )
}
