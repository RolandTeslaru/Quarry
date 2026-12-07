import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { constellationApp } from '../definition'

/** Constellation: the app itself, around every page of it — kept mounted as they change. */
export const Route = createFileRoute('/_shell/constellation')({
    component: () => (
        <App.Root app={constellationApp}>
            <Outlet />
        </App.Root>
    ),
})
