import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { mediasetsApp } from '../definition'

/** Mediaset Viewer: the app itself, around every page of it — kept mounted as they change. */
export const Route = createFileRoute('/_shell/mediasets')({
    component: () => (
        <App.Root app={mediasetsApp}>
            <Outlet />
        </App.Root>
    ),
})
