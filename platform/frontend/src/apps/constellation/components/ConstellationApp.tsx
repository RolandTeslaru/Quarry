import { useState } from 'react'
import type { Constellation } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { App } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { ConstellationCanvas } from '@/SDKs/ConstellationSDK/ui/Canvas'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { ResourceDetails } from '@/components/ResourceDetails'
import { useTask } from '@/hooks/useTask'

interface Props {
    rid: Constellation.Rid
}



export function ConstellationApp({ rid }: Props) {

    const app = App.useApp()

    const [constellation, isDirty] = ConstellationSDK.useStore(state => [
        state.documents[rid].constellation,
        state.documents[rid].isDirty,
    ] as const)

    const [detailsOpen, setDetailsOpen] = useState(true)
    const [saveTask, withSaveTask] = useTask()

    const save = withSaveTask(() => ConstellationSDK.actions.save(rid))

    return (
        <>
            <App.Background>
                <ConstellationCanvas rid={rid} />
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

                        <Button
                            intent='primary'
                            icon='floppy-disk'
                            disabled={!isDirty}
                            loading={saveTask.pending}
                            onClick={save}
                        >
                            Save
                        </Button>
                    </App.Float.Nav.End>
                </App.Float.Nav>

                <App.Float.Toolbar.Root aria-label='Canvas tools'>
                    <App.Float.Toolbar.Item
                        icon='plus'
                        label='Add object'
                        onClick={() => ConstellationSDK.dialogs.object.openAdd({ rid })}
                    />
                </App.Float.Toolbar.Root>

                {detailsOpen && (
                    <App.Float.RightSidebar className='self-start'>
                        <ResourceDetails resource={constellation} />
                    </App.Float.RightSidebar>
                )}
            </App.Float.Overlay>
        </>
    )
}
