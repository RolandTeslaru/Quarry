import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Home } from '@/AppKit'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceTable } from '@/components/ResourceTable'
import { ExploreAround } from '../components/ExploreAround'

export const Route = createFileRoute('/_shell/constellation/')({
    component: ConstellationHome,
})



function ConstellationHome() {

    const [, [constellationsRequest]] = ConstellationSDK.useWith(
        () => null,
        query => [query.constellations],
    )

    const constellations = constellationsRequest.data?.constellations

    return (
        <Home.Root>
            <Home.Header artwork={<ExploreAround />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Home.Toolbar>
                    <Home.Actions>
                        <Button
                            intent='success'
                            icon='plus'
                            onClick={() => ConstellationSDK.dialogs.constellation.openCreate()}
                        >
                            New constellation
                        </Button>
                    </Home.Actions>
                </Home.Toolbar>

                <Home.Section title='Recently opened'>
                    <Home.Recents />
                </Home.Section>

                <Home.Section
                    title='All constellations'
                    actions={
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh constellations'
                            loading={constellationsRequest.isFetching}
                            onClick={() => void constellationsRequest.refetch()}
                        />
                    }
                >
                    <ErrorNotice error={constellationsRequest.error} />

                    {constellationsRequest.isPending && (
                        <Skeleton className='h-24 w-full' aria-label='Loading constellations' />
                    )}

                    {constellations?.length === 0 && (
                        <p className='type-secondary'>No constellations yet.</p>
                    )}

                    {constellations && constellations.length > 0 && (
                        <ResourceTable resources={constellations} />
                    )}
                </Home.Section>
            </Home.Content>
        </Home.Root>
    )
}
