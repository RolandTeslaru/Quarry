import { useEffect, useState } from 'react'
import { EditorContent } from '@tiptap/react'
import { cn } from '@quarry/standard-ui/utils/cn'
import { App } from '@/AppKit'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { MentionsProvider } from '@/SDKs/DossierSDK/ui/mentions/MentionsProvider'
import { DossierNav } from './DossierNav'
import { Outline } from './Outline'
import { PrintedDossier } from './PrintedDossier'
import { SaveConflict } from './SaveConflict'
import { Ribbon } from './Ribbon'



export function DossierApp() {

    const canWrite = DossierSDK.useStore(state => state.dossier!.canWrite)

    const { reading, outline, ribbon, exporting } = DossierSDK.useStore(state => state.dossier!.view)

    const [delayRibbon, setDelayRibbon] = useState(true)

    const editor = DossierSDK.runtime.editor!

    // Not the editor's own autofocus: that runs when it's created, before the page shows it.
    useEffect(() => {
        if (canWrite)
            editor.commands.focus('start')
    }, [editor, canWrite])

    useEffect(() => {
        function flush() {
            void DossierSDK.actions.flush()
        }

        function shortcut(event: KeyboardEvent) {

            if (!event.metaKey && !event.ctrlKey)
                return

            switch (event.key.toLowerCase()) {
                case 's':
                    event.preventDefault()
                    flush()
                    break

                // The browser's own would print the app around the document.
                case 'p':
                    event.preventDefault()
                    DossierSDK.actions.view.setExporting(true)
                    break
            }
        }

        function beforeUnload(event: BeforeUnloadEvent) {

            const { dossier } = DossierSDK.state

            if (dossier && dossier.status !== 'saved') {
                flush()
                event.preventDefault()
            }
        }

        window.addEventListener('keydown', shortcut)
        window.addEventListener('beforeunload', beforeUnload)
        document.addEventListener('visibilitychange', flush)

        return () => {
            window.removeEventListener('keydown', shortcut)
            window.removeEventListener('beforeunload', beforeUnload)
            document.removeEventListener('visibilitychange', flush)
        }
    }, [])

    const showRibbon = ribbon && !reading

    return (
        <App.Overlay>
            <DossierNav />

            {outline && <Outline />}

            <App.Content className={cn('p-2 pb-8', showRibbon && 'scroll-pt-28')}>
                {canWrite && (
                    <div
                        inert={!showRibbon}
                        onTransitionEnd={() => setDelayRibbon(false)}
                        className={cn(
                            'sticky top-0 z-10 grid shrink-0 transition-[grid-template-rows,opacity,visibility]',
                            'duration-200 ease-out motion-reduce:transition-none',
                            'starting:invisible starting:grid-rows-[0fr] starting:opacity-0',
                            delayRibbon && 'motion-safe:delay-500',
                            showRibbon ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0',
                        )}
                    >
                        <div className='flex min-h-0 min-w-0 flex-col justify-end'>
                            <Ribbon />
                        </div>
                    </div>
                )}

                <SaveConflict />

                <MentionsProvider editor={editor}>
                    <EditorContent editor={editor} />
                </MentionsProvider>
            </App.Content>

            {exporting && <PrintedDossier />}
        </App.Overlay>
    )
}
