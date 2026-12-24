import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import type { Mediaset } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ResourceIcon } from '@/components/ResourceIcon'
import { resourceGlyph } from '@/routes/shell.layout/components/apps'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { fileSize } from '@/utils/format'
import { Mention, MissingMention } from './Mention'
import { useMentions } from './MentionsProvider'

export const MediaMention = Node.create({
    name:   'mediaMention',
    group:  'inline',
    inline: true,
    atom:   true,

    addAttributes() {
        return {
            itemRid: {
                parseHTML:  element => element.getAttribute('data-item-rid'),
                renderHTML: ({ itemRid }) => ({ 'data-item-rid': itemRid }),
            },
        }
    },

    parseHTML() {
        return [{ tag: 'span[data-media-mention]' }]
    },

    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes({ 'data-media-mention': '' }, HTMLAttributes)]
    },

    addNodeView() {
        return ReactNodeViewRenderer(MediaMentionView, { as: 'span' })
    },
})



function MediaMentionView({ node, selected }: NodeViewProps) {

    const { media } = useMentions()

    const rid: Mediaset.Item.Rid = node.attrs.itemRid
    const item = media.data?.[rid]

    if (!item) {
        return (
            <MissingMention
                selected={selected}
                loading={media.isPending || media.isPlaceholderData}
                failed={media.isError}
            />
        )
    }

    const name = item.logicalPath.split('/').at(-1)!

    return (
        <Mention
            icon={<ResourceIcon type='mediaset' />}
            name={name}
            tile={resourceGlyph('mediaset')?.tile ?? 'bg-muted'}
            selected={selected}
        >
            <div className='flex items-center gap-2'>
                <div className='min-w-0 flex-1'>
                    <p className='type-label wrap-anywhere'>{name}</p>
                    <p className='type-secondary'>{item.format.toUpperCase()} · {fileSize(item.bytes)}</p>
                </div>
                <Button
                    size='sm'
                    onClick={() => MediasetsSDK.dialogs.item.openPreview({ items: [item], index: 0 })}
                >
                    Open
                </Button>
            </div>
        </Mention>
    )
}
