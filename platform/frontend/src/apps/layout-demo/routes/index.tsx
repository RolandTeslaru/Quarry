import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { App } from '@/AppKitNext'
import { ClassicLayout } from '../components/ClassicLayout'
import { DemoNavigation } from '../components/DemoNavigation'
import { SampleTable } from '../components/SampleTable'
import { WorkspaceSample } from '../components/WorkspaceSample'
import { View } from '../components/samples'

export const Route = createFileRoute('/_shell/layout-demo/')({
    validateSearch: z.object({
        view: View.or(z.literal('classic')).optional(),
    }),
    component: LayoutDemo,
})



function LayoutDemo() {

    const { view = 'code' }     = Route.useSearch()
    const [details, setDetails] = useState(true)

    if (view === 'classic')
        return <ClassicLayout />

    return (
        <App.Overlay>
            <DemoNavigation
                view={view}
                details={details}
                toggleDetails={() => setDetails(open => !open)}
            />

            {view === 'code'
                ? <WorkspaceSample details={details} />
                : <SampleTable key={view} view={view} details={details} />}
        </App.Overlay>
    )
}
