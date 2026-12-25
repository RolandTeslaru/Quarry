import { useState } from 'react'
import { createFileRoute, Outlet } from '@tanstack/react-router'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Dock } from './components/Dock'
import { readDockExpanded, writeDockExpanded } from './components/preferences'

export const Route = createFileRoute('/_shell')({
    component: ShellLayout,
})

// The Dock is flat along the left edge, over the app, which fills the whole viewport. `--dock-width`
// is the Dock's width; App.SafeArea pads by it and the gap after it, so an app's overlay layer stays clear of it.
function ShellLayout() {
    const [expanded, setExpanded] = useState(readDockExpanded)

    function toggleDock() {
        const next = !expanded

        setExpanded(next)
        writeDockExpanded(next)
    }

    return (
        <div
            data-dock-expanded={expanded}
            className={cn(
                'relative h-screen',
                // The collapsed Dock's width, its top row's height and every app's nav height, flat or
                // floating: the corner where they meet is square, and the nav lines up with the Dock's top row.
                '[--shell-bar-size:--spacing(14)]',
                '[--dock-width:--spacing(58)]',
                'data-[dock-expanded=false]:[--dock-width:var(--shell-bar-size)]',
                'max-sm:[--dock-width:var(--shell-bar-size)]',
            )}
        >
            <div className='fixed top-0 left-0 z-50 h-screen'>
                <Dock expanded={expanded} onToggle={toggleDock} />
            </div>

            <main className='h-screen min-w-0 overflow-auto'>
                <Outlet />
            </main>
        </div>
    )
}
