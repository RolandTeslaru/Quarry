import { useState } from 'react'
import type { ObjectExplorer } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { App } from '@/AppKit'
import { ObjectExplorerSDK } from '@/SDKs/ObjectExplorerSDK/sdk'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ResourceDetails } from '@/components/ResourceDetails'

interface Props {
    rid: ObjectExplorer.Exploration.Rid
}



export function ExplorationApp({ rid }: Props) {

    const app = App.useApp()

    const exploration = ObjectExplorerSDK.useStore(state => state.explorations[rid])

    const [detailsOpen, setDetailsOpen] = useState(true)

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={app.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} />
                    </App.Nav.Rows>
                </App.Nav.Start>

                <App.Nav.End>
                    <Button
                        variant='minimal'
                        icon='panel-stats'
                        aria-label={detailsOpen ? 'Hide details panel' : 'Show details panel'}
                        aria-pressed={detailsOpen}
                        onClick={() => setDetailsOpen(open => !open)}
                    />
                </App.Nav.End>
            </App.Nav>

            <App.Content />

            {detailsOpen && (
                <App.RightSidebar>
                    <ResourceDetails resource={exploration} />
                </App.RightSidebar>
            )}
        </App.Overlay>
    )
}
