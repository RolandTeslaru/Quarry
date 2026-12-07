import { createFileRoute } from '@tanstack/react-router'
import { Home } from '@/AppKit'

export const Route = createFileRoute('/_shell/object-explorer/')({
    component: ObjectExplorerHome,
})

/** Object Explorer's home: its header only, until explorations exist. */
function ObjectExplorerHome() {
    return (
        <Home.Root>
            <Home.Header>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content />
        </Home.Root>
    )
}
