import type { Editor } from '@tiptap/react'
import type { IconName } from '@quarry/standard-ui/icons'

interface Mark {
    label: string
    icon:  IconName
}

export const marks: Record<string, Mark> = {
    bold: {
        label: 'Bold',
        icon:  'bold',
    },
    italic: {
        label: 'Italic',
        icon:  'italic',
    },
    underline: {
        label: 'Underline',
        icon:  'underline',
    },
    strike: {
        label: 'Strikethrough',
        icon:  'strikethrough',
    },
    code: {
        label: 'Inline code',
        icon:  'code',
    },
    highlight: {
        label: 'Highlight',
        icon:  'highlight',
    },
}



export function clearFormatting(editor: Editor) {
    editor.chain().focus().unsetAllMarks().clearNodes().run()
}
