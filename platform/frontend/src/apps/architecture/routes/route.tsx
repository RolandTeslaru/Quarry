import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { architectureApp } from '../definition'

/** Architecture: the app itself, around every page of it. */
export const Route = createFileRoute('/_shell/architecture')({
    component: () => (
        <App.Root app={architectureApp}>
            <Outlet />
        </App.Root>
    ),
})
