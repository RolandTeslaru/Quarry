import { useEffect, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Highlight } from '@tiptap/extension-highlight'
import { TextAlign } from '@tiptap/extension-text-align'
import { TextStyleKit } from '@tiptap/extension-text-style'
import { StarterKit } from '@tiptap/starter-kit'
import type { Dossier } from '@quarry/shared/domain'
import { cn } from '@quarry/standard-ui/utils/cn'
import { App } from '@/AppKit'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { DossierNav } from './DossierNav'
import { Caption } from './figures/Caption'
import { ConstellationFigure } from './figures/ConstellationFigure'
import { MediaFigure } from './figures/MediaFigure'
import { MediaMention } from './mentions/MediaMention'
import { MentionsProvider } from './mentions/MentionsProvider'
import { ObjectMention } from './mentions/ObjectMention'
import { ResourceMention } from './mentions/ResourceMention'
import { Outline } from './Outline'
import { SaveConflict } from './SaveConflict'
import { Ribbon } from './Ribbon'

const extensions = [
    StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link:    false,
    }),
    TextStyleKit.configure({ backgroundColor: false }),
    TextAlign.configure({ types: ['paragraph', 'heading'] }),
    Highlight,
    ObjectMention,
    ResourceMention,
    MediaMention,
    MediaFigure,
    ConstellationFigure,
    Caption,
]

const page = [
    'surface-panel mx-auto w-full max-w-[820px] min-h-[1060px] cursor-text border shadow-sm',
    'px-[clamp(2rem,8%,6rem)] py-16 text-base leading-normal text-foreground outline-none',
    '[&_p+p]:mt-3 [&_h1]:text-[32px] [&_h2]:text-2xl [&_h3]:text-xl',
    '[&_:is(h1,h2,h3)]:font-semibold [&_:is(h1,h2,h3)]:tracking-tight',
    '[&_:is(h1,h2,h3)]:leading-tight [&_:is(h1,h2,h3)]:mb-3',
    '[&_:is(h1,h2,h3):not(:first-child)]:mt-6',
    '[&_ul]:list-disc [&_ol]:list-decimal [&_:is(ul,ol)]:pl-7 [&_:is(ul,ol)]:my-2',
    '[&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-primary/40',
    '[&_blockquote]:pl-4 [&_blockquote]:italic',
    '[&_mark]:bg-yellow-200 [&_mark]:text-yellow-950',
    '[&_code]:font-mono [&_code]:text-sm [&_code]:bg-muted [&_code]:rounded [&_code]:px-1',
    '[&_pre]:my-3 [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-3 [&_pre_code]:p-0',
    '[&_hr]:my-5 [&_hr]:border-border',
].join(' ')

interface Props {
    rid: Dossier.Rid
}



export function DossierApp({ rid }: Props) {

    const canWrite = DossierSDK.useStore(state => state.documents[rid].canWrite)

    const [reading, setReading]           = useState(!canWrite)
    const [outline, setOutline]           = useState(false)
    const [ribbon, setRibbon]             = useState(true)
    const [delayRibbon, setDelayRibbon]   = useState(true)

    const editor = useEditor({
        extensions,
        content:   DossierSDK.state.documents[rid].content,
        editable:  canWrite,
        autofocus: canWrite && 'start',
        editorProps: {
            attributes: {
                class:            page,
                role:             'textbox',
                'aria-label':     'Dossier content',
                'aria-multiline': 'true',
            },
        },
        onUpdate({ editor }) {
            DossierSDK.actions.edit(rid, editor.getJSON())
        },
    })

    useEffect(() => {
        function flush() {
            void DossierSDK.actions.flush(rid)
        }

        function save(event: KeyboardEvent) {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
                event.preventDefault()
                flush()
            }
        }

        function beforeUnload(event: BeforeUnloadEvent) {

            const draft = DossierSDK.state.documents[rid]

            if (draft && draft.status !== 'saved') {
                flush()
                event.preventDefault()
            }
        }

        window.addEventListener('keydown', save)
        window.addEventListener('beforeunload', beforeUnload)
        document.addEventListener('visibilitychange', flush)

        return () => {
            window.removeEventListener('keydown', save)
            window.removeEventListener('beforeunload', beforeUnload)
            document.removeEventListener('visibilitychange', flush)
        }
    }, [rid])

    function changeReadingMode(reading: boolean) {

        editor.setEditable(!reading, false)
        setDelayRibbon(false)
        setReading(reading)
    }

    function toggleRibbon() {

        setDelayRibbon(false)
        setRibbon(!ribbon)
    }

    const showRibbon = ribbon && !reading

    return (
        <App.Overlay>
            <DossierNav
                rid={rid}
                editor={editor}
                canWrite={canWrite}
                reading={reading}
                outline={outline}
                ribbon={ribbon}
                onReadingChange={changeReadingMode}
                toggleOutline={() => setOutline(!outline)}
                toggleRibbon={toggleRibbon}
            />

            {outline && <Outline editor={editor} />}

            <App.Content className={cn('p-2 pb-8', showRibbon && 'scroll-pt-28')}>
                {canWrite && (
                    <div
                        inert={!showRibbon}
                        className={cn(
                            'sticky top-0 z-10 grid shrink-0 transition-[grid-template-rows,opacity,visibility]',
                            'duration-200 ease-out motion-reduce:transition-none',
                            'starting:invisible starting:grid-rows-[0fr] starting:opacity-0',
                            delayRibbon && 'motion-safe:delay-500',
                            showRibbon ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0',
                        )}
                    >
                        <div className='flex min-h-0 min-w-0 flex-col justify-end'>
                            <Ribbon editor={editor} />
                        </div>
                    </div>
                )}

                <SaveConflict rid={rid} editor={editor} />

                <MentionsProvider editor={editor}>
                    <EditorContent editor={editor} />
                </MentionsProvider>
            </App.Content>
        </App.Overlay>
    )
}
