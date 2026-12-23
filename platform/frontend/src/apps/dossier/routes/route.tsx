import { createFileRoute, Outlet } from '@tanstack/react-router'
import { App } from '@/AppKit'
import { dossierApp } from '../definition'

export const Route = createFileRoute('/_shell/dossier')({
    component: () => (
        <App.Root app={dossierApp}>
            <Outlet />
        </App.Root>
    ),
})
