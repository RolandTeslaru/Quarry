import { useEditorState } from '@tiptap/react'
import { App } from '@/AppKit'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'

interface Heading {
    text:  string
    level: number
    pos:   number
}



export function Outline() {

    const editor = DossierSDK.runtime.editor!

    const headings = useEditorState({
        editor,
        selector: ({ editor }) => {
            const result: Heading[] = []

            editor.state.doc.descendants((node, pos) => {
                if (node.type.name === 'heading') {
                    result.push({
                        text:  node.textContent,
                        level: node.attrs.level,
                        pos,
                    })
                }
            })

            return result
        },
    })

    function goTo(pos: number) {

        const heading = editor.view.nodeDOM(pos)

        if (heading instanceof HTMLElement)
            heading.scrollIntoView({ block: 'start' })
    }

    return (
        <App.LeftSidebar className='w-56 p-3'>
            <h2 className='type-section-title mb-2 px-2'>Outline</h2>

            {headings.length === 0 && (
                <p className='type-secondary px-2'>Apply a heading style to add a section.</p>
            )}

            {headings.map(heading => (
                <Button
                    key={heading.pos}
                    variant='minimal'
                    className='shrink-0 justify-start'
                    style={{ paddingLeft: 8 + (heading.level - 1) * 12 }}
                    onClick={() => goTo(heading.pos)}
                >
                    <span className='truncate'>{heading.text || 'Untitled heading'}</span>
                </Button>
            ))}
        </App.LeftSidebar>
    )
}
