import { useEffect } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import type { LineageExplorer } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { LineageExplorerSDK } from '@/SDKs/LineageExplorerSDK/sdk'
import { LineageBranchSelect } from '@/SDKs/LineageExplorerSDK/ui/BranchSelect'
import { LineageCanvas } from '@/SDKs/LineageExplorerSDK/ui/Canvas'
import { LineageLegend } from '@/SDKs/LineageExplorerSDK/ui/Legend'
import { LineageToolbar } from '@/SDKs/LineageExplorerSDK/ui/Toolbar'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { lineageExplorerApp } from '../definition'

interface Props {
    rid: LineageExplorer.Exploration.Rid
}

/** The Lineage Explorer app on one exploration: its document, which its route's loader opened. */
export function ExplorationApp({ rid }: Props) {
    const openRid = LineageExplorerSDK.useStore(state => state.document?.exploration.rid)

    // Switching explorations: until the new one is open, the open document is still the old one.
    if (openRid !== rid)
        return null

    return (
        <ReactFlowProvider>
            <Exploration rid={rid} />
        </ReactFlowProvider>
    )
}

function Exploration({ rid }: Props) {
    const [isDirty, isLegendVisible] = LineageExplorerSDK.useDocument(d => [d.isDirty, d.legend.isVisible])

    useEffect(() => {
        function onVisibilityChange() {
            if (document.visibilityState === 'hidden')
                void LineageExplorerSDK.actions.exploration.flush()
        }

        function beforeUnload(event: BeforeUnloadEvent) {
            if (!LineageExplorerSDK.state.document?.isDirty)
                return

            void LineageExplorerSDK.actions.exploration.flush()
            event.preventDefault()
            event.returnValue = ''
        }

        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('beforeunload', beforeUnload)

        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange)
            window.removeEventListener('beforeunload', beforeUnload)
        }
    }, [])

    return (
        <>
            <App.Background>
                <LineageCanvas />
            </App.Background>

            <App.Float.Overlay className="[grid-template-areas:'nav_nav_right'_'left_content_right']">
                <App.Float.Header>
                    <App.Float.Nav>
                        <App.Float.Nav.Start>
                            <App.Float.Nav.Icon glyph={lineageExplorerApp.glyph} />
                            <App.Float.Nav.Rows>
                                <ResourceBreadcrumbs rid={rid} />
                            </App.Float.Nav.Rows>
                        </App.Float.Nav.Start>

                        <App.Float.Nav.End>
                            <LineageBranchSelect />
                        </App.Float.Nav.End>
                    </App.Float.Nav>

                    {/* Outside the bar, which would otherwise change width with every edit. */}
                    {isDirty && <span className='mt-surface-gap type-secondary'>Unsaved</span>}
                </App.Float.Header>

                {/* Over the legend's column too: the graph is wide, and the legend no taller than the toolbar. */}
                <div className='pointer-events-none! flex min-w-0 flex-col [grid-column:content-start/right-end] [grid-row:2]'>
                    <LineageToolbar />
                    <div ref={LineageExplorerSDK.runtime.viewport} className='min-h-0 flex-1' />
                </div>

                {isLegendVisible && <LineageLegend />}
            </App.Float.Overlay>
        </>
    )
}
