import { createFileRoute } from '@tanstack/react-router'
import { Home } from '@/AppKit'

export const Route = createFileRoute('/_shell/constellation/')({
    component: ConstellationHome,
})

/** Constellation's home: its header only, until constellations exist. */
function ConstellationHome() {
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
