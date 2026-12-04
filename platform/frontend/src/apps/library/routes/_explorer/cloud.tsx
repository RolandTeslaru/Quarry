import { createFileRoute } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { Empty } from '@/components/Empty'
import { LibraryLeftNav } from '../../components/LibraryLeftNav'
import { libraryApp } from '../../definition'

export const Route = createFileRoute('/_shell/library/_explorer/cloud')({
    component: CloudRoute,
})

/** Files from cloud storage: not built yet. */
function CloudRoute() {
    return (
        <>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={libraryApp.glyph} />
                    <App.Nav.Rows>
                        <App.Nav.Title>Cloud</App.Nav.Title>
                    </App.Nav.Rows>
                </App.Nav.Start>
            </App.Nav>

            <App.LeftSidebar>
                <LibraryLeftNav active='cloud' />
            </App.LeftSidebar>

            <App.Content>
                <div className='px-6 pt-4 pb-6'>
                    <Empty icon='cloud' title='Cloud is coming' description='Files from cloud storage will show up here.' />
                </div>
            </App.Content>
        </>
    )
}
