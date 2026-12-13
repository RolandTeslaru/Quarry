import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Home } from '@/AppKit'
import { ObjectExplorerSDK } from '@/SDKs/ObjectExplorerSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceTable } from '@/components/ResourceTable'
import { FilterPath } from '../components/FilterPath'

export const Route = createFileRoute('/_shell/object-explorer/')({
    component: ObjectExplorerHome,
})



function ObjectExplorerHome() {

    const [, [explorationsRequest]] = ObjectExplorerSDK.useWith(
        () => null,
        query => [query.explorations],
    )

    const explorations = explorationsRequest.data?.explorations

    return (
        <Home.Root>
            <Home.Header artwork={<FilterPath />}>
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
                            onClick={() => ObjectExplorerSDK.dialogs.exploration.openCreate()}
                        >
                            New object exploration
                        </Button>
                    </Home.Actions>
                </Home.Toolbar>

                <Home.Section title='Recently opened'>
                    <Home.Recents />
                </Home.Section>

                <Home.Section
                    title='All explorations'
                    actions={
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh explorations'
                            loading={explorationsRequest.isFetching}
                            onClick={() => void explorationsRequest.refetch()}
                        />
                    }
                >
                    <ErrorNotice error={explorationsRequest.error} />

                    {explorationsRequest.isPending && (
                        <Skeleton className='h-24 w-full' aria-label='Loading explorations' />
                    )}

                    {explorations?.length === 0 && (
                        <p className='type-secondary'>No explorations yet.</p>
                    )}

                    {explorations && explorations.length > 0 && (
                        <ResourceTable resources={explorations} />
                    )}
                </Home.Section>
            </Home.Content>
        </Home.Root>
    )
}
