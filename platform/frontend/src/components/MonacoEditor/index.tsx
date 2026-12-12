import { Suspense, lazy, useEffect, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { EditorProps } from '@monaco-editor/react'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { useDocumentTheme } from '@quarry/standard-ui/foundations/theme'

// Monaco and its workers load with the first editor shown, not with the app.
const LazyEditor = lazy(() => import('./editor'))

const FONT_FAMILY = "'JetBrains Mono', monospace"
const FONT_SIZE = 13

// Roots whose unmount is queued but hasn't run, by container: StrictMode's dev-only mount → cleanup → mount
// probe mounts again on the same container first, and takes the root back instead of creating a second.
const pendingUnmounts = new WeakMap<HTMLElement, Root>()

const loadingFallback = (
    <div className='absolute inset-0 flex items-center justify-center gap-2'>
        <Spinner className='size-4' role='status' aria-label='Loading the editor' />
        <span className='type-secondary'>Loading the editor…</span>
    </div>
)

interface Props {
    language: string
    value:    string
    /** Leave out to show the text read-only. */
    onChange?: (value: string) => void
    options?:  EditorProps['options']
}

/**
 * Monaco, bundled (after PretzelGraph's MonacoEditor). Fills its parent, which must be positioned. Read-only
 * unless given `onChange`.
 *
 *   <div className='relative flex-1'><MonacoEditor language='json' value={text} /></div>
 */
export function MonacoEditor({ language, value, onChange, options }: Props) {

    const theme        = useDocumentTheme()
    const containerRef = useRef<HTMLDivElement>(null)
    const rootRef      = useRef<Root | null>(null)

    // @monaco-editor/react's mount effect breaks under StrictMode's probe (a second create races the half-disposed
    // first). A root of our own isn't under the app's <StrictMode>, so the editor mounts once.
    useEffect(() => {
        const container = containerRef.current!
        const root = pendingUnmounts.get(container) ?? createRoot(container)

        pendingUnmounts.delete(container)
        rootRef.current = root

        // Queued: this cleanup can run inside the outer tree's commit, where unmounting another root throws.
        return () => {
            pendingUnmounts.set(container, root)
            rootRef.current = null

            queueMicrotask(() => {
                if (pendingUnmounts.get(container) !== root)
                    return

                pendingUnmounts.delete(container)
                root.unmount()
            })
        }
    }, [])

    useEffect(() => {
        rootRef.current?.render(
            <Suspense fallback={loadingFallback}>
                <LazyEditor
                    height='100%'
                    language={language}
                    value={value}
                    theme={theme === 'dark' ? 'vs-dark' : 'light'}
                    onChange={next => onChange?.(next ?? '')}
                    options={{
                        readOnly:             !onChange,
                        domReadOnly:          !onChange,
                        minimap:              { enabled: false },
                        fontFamily:           FONT_FAMILY,
                        fontSize:             FONT_SIZE,
                        padding:              { top: 8 },
                        scrollBeyondLastLine: false,
                        ...options,
                    }}
                />
            </Suspense>,
        )
    }, [language, value, onChange, options, theme])

    // The editor's own backgrounds off: it takes its parent's surface.
    return (
        <div
            ref={containerRef}
            className={`absolute inset-0
                [&_.monaco-editor]:bg-transparent! [&_.monaco-editor-background]:bg-transparent!
                [&_.monaco-editor_.margin]:bg-transparent!`}
        />
    )
}
