import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { objectExplorerApp } from '../definition'

/** Object Explorer: the app itself, around every page of it — kept mounted as they change. */
export const Route = createFileRoute('/_shell/object-explorer')({
    component: () => (
        <App.Root app={objectExplorerApp}>
            <Outlet />
        </App.Root>
    ),
})
