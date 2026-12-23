import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Ontology } from '@quarry/shared/domain'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { InspectorProperties } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectInspector'
import { DEFAULT_OBJECT_TYPE_UI, ObjectInstanceIcon, TYPE_ACCENTS } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { Mention, MissingMention } from './Mention'
import { useMentions } from './MentionsProvider'

import Reference = Ontology.Object.Reference

interface CardProps {
    item: Ontology.Object.Instance
    type: Ontology.ObjectType.Meta
}

export const ObjectMention = Node.create({
    name:   'objectMention',
    group:  'inline',
    inline: true,
    atom:   true,

    // Tiptap's own parser would turn a key made of digits into a number.
    addAttributes() {
        return {
            objectTypeRid: {
                parseHTML:  element => element.getAttribute('data-object-type-rid'),
                renderHTML: ({ objectTypeRid }) => ({ 'data-object-type-rid': objectTypeRid }),
            },
            primaryKey: {
                parseHTML:  element => element.getAttribute('data-primary-key'),
                renderHTML: ({ primaryKey }) => ({ 'data-primary-key': primaryKey }),
            },
        }
    },

    parseHTML() {
        return [{ tag: 'span[data-object-mention]' }]
    },

    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes({ 'data-object-mention': '' }, HTMLAttributes)]
    },

    addNodeView() {
        return ReactNodeViewRenderer(ObjectMentionView, { as: 'span' })
    },
})



function ObjectMentionView({ node, selected }: NodeViewProps) {

    const { objects, types } = useMentions()

    const reference = node.attrs as Reference
    const item      = objects.data?.[Reference.getKey(reference)]
    const type      = types.data?.[reference.objectTypeRid]

    if (!item || !type) {
        const loading = objects.isPending || objects.isPlaceholderData || types.isPending || types.isPlaceholderData

        return (
            <MissingMention
                selected={selected}
                loading={loading}
                failed={objects.isError || types.isError}
            />
        )
    }

    const accent = TYPE_ACCENTS[type.ui.color] ?? TYPE_ACCENTS[DEFAULT_OBJECT_TYPE_UI.color]

    return (
        <Mention
            icon={<ObjectInstanceIcon ui={type.ui} size={16} />}
            name={item.title}
            tile={accent.tile}
            selected={selected}
        >
            <ObjectCard item={item} type={type} />
        </Mention>
    )
}



function ObjectCard({ item, type }: CardProps) {

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(type.rid)],
    )

    return (
        <div className='flex max-h-96 flex-col gap-3 overflow-y-auto'>
            <div className='flex items-center gap-2'>
                <ObjectInstanceIcon ui={type.ui} size={28} />
                <div className='min-w-0'>
                    <p className='type-label wrap-anywhere'>{item.title}</p>
                    <p className='type-secondary'>{type.name}</p>
                </div>
            </div>

            {request.isPending && <Skeleton className='h-32' />}
            {request.isError && <ErrorNotice error={request.error} />}
            {request.data && <InspectorProperties item={item} type={request.data} />}
        </div>
    )
}
