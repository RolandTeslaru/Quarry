import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Link } from '@tanstack/react-router'
import { Library } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ResourceIcon } from '@/components/ResourceIcon'
import { RESOURCE_TYPE_LABELS, resourceGlyph, resourceRoute } from '@/routes/shell.layout/components/apps'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { Mention, MissingMention } from './Mention'
import { useMentions } from './MentionsProvider'

export const ResourceMention = Node.create({
    name:   'resourceMention',
    group:  'inline',
    inline: true,
    atom:   true,

    addAttributes() {
        return {
            rid: {
                parseHTML:  element => element.getAttribute('data-rid'),
                renderHTML: ({ rid }) => ({ 'data-rid': rid }),
            },
        }
    },

    parseHTML() {
        return [{ tag: 'span[data-resource-mention]' }]
    },

    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes({ 'data-resource-mention': '' }, HTMLAttributes)]
    },

    addNodeView() {
        return ReactNodeViewRenderer(ResourceMentionView, { as: 'span' })
    },
})



function ResourceMentionView({ node, selected }: NodeViewProps) {

    const { resources } = useMentions()

    const rid: Library.Resource.Rid = node.attrs.rid

    // One just picked was already listed in the Library, so it shows before the lookup returns.
    const listed   = LibrarySDK.useStore(state => state.resources[rid])
    const loading  = resources.isPending || resources.isPlaceholderData
    const resource = resources.data?.[rid] ?? (loading ? listed : undefined)

    if (!resource) {
        return (
            <MissingMention
                selected={selected}
                loading={loading}
                failed={resources.isError}
            />
        )
    }

    return (
        <Mention
            icon={<ResourceIcon type={resource.type} />}
            name={resource.name}
            tile={resourceGlyph(resource.type)?.tile ?? 'bg-muted'}
            selected={selected}
        >
            <div className='flex items-center gap-2'>
                <ResourceIcon type={resource.type} size='sm' />
                <div className='min-w-0 flex-1'>
                    <p className='type-label truncate'>{resource.name}</p>
                    <p className='type-secondary'>{RESOURCE_TYPE_LABELS[resource.type]}</p>
                </div>
                <Button asChild size='sm'>
                    <Link {...resourceRoute(resource.type, resource.rid)}>Open</Link>
                </Button>
            </div>

            {resource.description && (
                <p className='type-body mt-2 line-clamp-4'>{resource.description}</p>
            )}
        </Mention>
    )
}
