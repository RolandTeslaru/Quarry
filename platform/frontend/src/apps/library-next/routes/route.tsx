import { createFileRoute, Outlet } from '@tanstack/react-router'
import { z } from 'zod'
import { App } from '@/AppKitNext'
import { libraryNextApp } from '../definition'

export const Route = createFileRoute('/_shell/library-next')({
    validateSearch: z.object({
        view: z.enum(['recents', 'trash']).optional(),
    }),
    component: () => (
        <App.Root app={libraryNextApp}>
            <Outlet />
        </App.Root>
    ),
})
