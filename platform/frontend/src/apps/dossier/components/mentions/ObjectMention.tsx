import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Ontology } from '@quarry/shared/domain'
import { ObjectCard } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectCard'
import { DEFAULT_OBJECT_TYPE_UI, ObjectInstanceIcon, TYPE_ACCENTS } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { Mention, MissingMention } from './Mention'
import { useMentions } from './MentionsProvider'

import Reference = Ontology.Object.Reference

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
