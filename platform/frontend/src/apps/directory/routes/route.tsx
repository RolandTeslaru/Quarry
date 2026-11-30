import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { directoryApp } from '../definition'

/** Directory: the app itself, around every page of it — kept mounted as they change. */
export const Route = createFileRoute('/_shell/directory')({
    component: () => (
        <App.Root app={directoryApp}>
            <Outlet />
        </App.Root>
    ),
})
