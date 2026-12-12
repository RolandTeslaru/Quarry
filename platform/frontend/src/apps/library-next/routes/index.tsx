import { createFileRoute } from '@tanstack/react-router'
import { Explorer } from '../components/Explorer'

export const Route = createFileRoute('/_shell/library-next/')({
    component: ProjectsRoute,
})



function ProjectsRoute() {
    const { view } = Route.useSearch()

    return <Explorer cwd={null} view={view} />
}
