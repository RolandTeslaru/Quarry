import { useState } from 'react'
import { Background, Controls, ReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Constellation } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ResourceDetails } from '@/components/ResourceDetails'
import { readTheme } from '@/routes/shell.layout/components/preferences'

interface Props {
    rid: Constellation.Rid
}



export function ConstellationApp({ rid }: Props) {

    const app = App.useApp()

    const constellation = ConstellationSDK.useStore(state => state.constellations[rid])

    const [detailsOpen, setDetailsOpen] = useState(true)

    return (
        <>
            <App.Background>
                <ReactFlow colorMode={readTheme()}>
                    <Background />
                    <Controls position='bottom-right' showInteractive={false} showFitView={false} />
                </ReactFlow>
            </App.Background>

            <App.Float.Overlay>
                <App.Float.Nav>
                    <App.Float.Nav.Start>
                        <App.Float.Nav.Icon glyph={app.glyph} />
                        <App.Float.Nav.Rows>
                            <ResourceBreadcrumbs rid={rid} />
                        </App.Float.Nav.Rows>
                    </App.Float.Nav.Start>

                    <App.Float.Nav.End>
                        <Button
                            variant='minimal'
                            icon='panel-stats'
                            aria-label={detailsOpen ? 'Hide details panel' : 'Show details panel'}
                            aria-pressed={detailsOpen}
                            onClick={() => setDetailsOpen(open => !open)}
                        />
                    </App.Float.Nav.End>
                </App.Float.Nav>

                {detailsOpen && (
                    <App.Float.RightSidebar className='self-start'>
                        <ResourceDetails resource={constellation} />
                    </App.Float.RightSidebar>
                )}
            </App.Float.Overlay>
        </>
    )
}
