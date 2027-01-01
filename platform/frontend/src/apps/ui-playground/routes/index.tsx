import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { PlaygroundApp } from '../components/PlaygroundApp'
import { EXPERIMENTS } from '../constants'

const DEFAULT_EXPERIMENT = 'menu-panels'

export const Route = createFileRoute('/_shell/ui-playground/')({
    validateSearch: z.object({
        experiment: z.string().refine(id => EXPERIMENTS[id] !== undefined).optional().catch(undefined),
    }),
    component: PlaygroundPage,
})



function PlaygroundPage() {

    const { experiment = DEFAULT_EXPERIMENT } = Route.useSearch()

    return <PlaygroundApp experiment={experiment} />
}
