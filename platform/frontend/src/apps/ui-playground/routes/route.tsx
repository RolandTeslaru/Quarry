import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { uiPlaygroundApp } from '../definition'

/** UI playground: the app itself, around every page of it — kept mounted as they change. */
export const Route = createFileRoute('/_shell/ui-playground')({
    component: () => (
        <App.Root app={uiPlaygroundApp}>
            <Outlet />
        </App.Root>
    ),
})
