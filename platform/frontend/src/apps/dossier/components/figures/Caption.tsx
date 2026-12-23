import { mergeAttributes, Node } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

// A figure's own line of text. A node of its own, so a heading or list button can't turn the figure into one.
export const Caption = Node.create({
    name:      'caption',
    content:   'inline*',
    defining:  true,
    isolating: true,

    parseHTML() {
        return [{ tag: 'figcaption' }]
    },

    renderHTML({ HTMLAttributes }) {
        return ['figcaption', mergeAttributes(HTMLAttributes), 0]
    },

    addKeyboardShortcuts() {
        return {
            // On to the text after the figure.
            Enter: ({ editor }) => {

                // Not isActive, which a selected figure's caption also is.
                if (editor.state.selection.$from.parent.type.name !== this.name)
                    return false

                return editor.commands.command(({ state, tr, dispatch }) => {

                    const after = state.selection.$from.after(-1)

                    if (dispatch) {
                        tr.insert(after, state.schema.nodes.paragraph.create())
                        tr.setSelection(TextSelection.create(tr.doc, after + 1))
                        tr.scrollIntoView()
                    }

                    return true
                })
            },

            // An empty caption takes its figure with it.
            Backspace: ({ editor }) => {

                const { empty, $from } = editor.state.selection

                if (!empty || $from.parent.type.name !== this.name || $from.parent.content.size > 0)
                    return false

                return editor.commands.deleteRange({
                    from: $from.before(-1),
                    to:   $from.after(-1),
                })
            },
        }
    },
})
