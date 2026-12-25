import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { EditorContent, useEditor } from '@tiptap/react'
import { cn } from '@quarry/standard-ui/utils/cn'
import { applyTheme, readTheme } from '@/routes/shell.layout/components/preferences'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { extensions, textStyles } from '@/SDKs/DossierSDK/ui/content'
import { MentionsProvider } from '@/SDKs/DossierSDK/ui/mentions/MentionsProvider'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'

// Tailwind has no classes for the page itself. The document is A4's 210 mm less these margins.
const getPageStyles = (name: string) => `
    @page {
        size: A4;
        margin: 22mm 18mm 20mm;

        @top-left     { content: ${JSON.stringify(name)}; font: 9pt sans-serif; color: #5f6b7c; }
        @bottom-right { content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: #5f6b7c; }
    }

    @media print {
        body > :not([data-printed-dossier]) { display: none !important; }
        html, body { height: auto; overflow: visible; background: white; }
        .react-flow__controls { display: none; }
    }
`

const printed = cn(
    textStyles,
    '[print-color-adjust:exact] [&_figure]:break-inside-avoid [&_:is(h1,h2,h3)]:break-after-avoid',
)

const LOADING = '[data-slot="skeleton"], [role="status"], .react-renderer:empty, .react-flow__node[style*="hidden"]'



// The document alone, laid out as wide as the paper. It's drawn out of sight, and printed once everything in it has loaded.
export function PrintedDossier() {

    const container = useRef<HTMLDivElement>(null)

    const rid = DossierSDK.useStore(state => state.dossier!.rid)

    const name = LibrarySDK.useStore(state => LibrarySDK.selectors.path(state, rid).at(-1)?.name) ?? 'Dossier'

    const editor = useEditor({
        extensions,
        content:     DossierSDK.state.dossier!.content,
        editable:    false,
        editorProps: { attributes: { class: printed } },
    })

    useEffect(() => {

        let closed = false

        async function open() {

            await waitUntilDrawn(container.current!)

            if (closed)
                return

            await print(name)
            DossierSDK.actions.view.setExporting(false)
        }

        void open()

        return () => {
            closed = true
        }
    }, [])

    return createPortal(
        <div
            ref={container}
            data-printed-dossier
            inert
            className='fixed top-0 -left-[300vw] w-[174mm] print:static'
        >
            <style>{getPageStyles(name)}</style>

            <MentionsProvider editor={editor}>
                <EditorContent editor={editor} />
            </MentionsProvider>
        </div>,
        document.body,
    )
}



async function waitUntilDrawn(container: HTMLElement): Promise<void> {

    await document.fonts.ready

    do {
        await wait(100)
    } while (container.querySelector(LOADING) || [...container.querySelectorAll('img')].some(image => !image.complete))
}



// Paper is light, whatever the app is. The browser names the file after the page's title.
async function print(name: string): Promise<void> {

    const { title } = document
    const theme = readTheme()

    document.title = name
    applyTheme('light')
    await wait(100)

    await new Promise(resolve => {
        window.addEventListener('afterprint', resolve, { once: true })
        window.print()
    })

    document.title = title
    applyTheme(theme)
}



function wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
}
