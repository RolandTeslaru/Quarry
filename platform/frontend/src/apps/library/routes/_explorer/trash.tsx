import { createFileRoute } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { LibraryExplorer } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { LibraryLeftNav } from '../../components/LibraryLeftNav'
import { libraryApp } from '../../definition'

export const Route = createFileRoute('/_shell/library/_explorer/trash')({
    component: TrashRoute,
})



function TrashRoute() {
    return (
        <LibraryExplorer.Trash>
            {(actions, items) => (
                <>
                    <App.Nav>
                        <App.Nav.Start>
                            <App.Nav.Icon glyph={libraryApp.glyph} />
                            <App.Nav.Rows>
                                <App.Nav.Title>Trash</App.Nav.Title>
                            </App.Nav.Rows>
                        </App.Nav.Start>

                        <App.Nav.End>{actions}</App.Nav.End>
                    </App.Nav>

                    <App.LeftSidebar>
                        <LibraryLeftNav active='trash' />
                    </App.LeftSidebar>

                    <App.Content className='p-2'>{items}</App.Content>
                </>
            )}
        </LibraryExplorer.Trash>
    )
}
