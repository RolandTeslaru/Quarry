import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { DatasetIllustration } from '@quarry/standard-ui/icons'
import { Home } from '@/AppKit'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { number } from '@/utils/format'
import { VersionHistory } from '../components/VersionHistory'

export const Route = createFileRoute('/_shell/datasets/')({
    component: DatasetsHome,
})

/** The dataset app's home: every dataset the user can see. */
function DatasetsHome() {
    const navigate = useNavigate()

    const [, [datasetsRequest]] = DatasetsSDK.useWith(
        () => null,
        query => [query.datasets],
    )

    const datasets = datasetsRequest.data?.datasets ?? []

    return (
        <Home.Root>
            <Home.Header artwork={<VersionHistory />}>
                <Home.Logo>
                    {/* The full sheet — the app icon is the small one, with a stronger border. */}
                    <DatasetIllustration style={{ width: 72, height: 72 }} />
                </Home.Logo>
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Home.Section title='Recently opened'>
                    <Home.Recents />
                </Home.Section>

                <Home.Section
                    title='All datasets'
                    meta={<>{number(datasets.length)} you can see</>}
                    actions={
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh datasets'
                            loading={datasetsRequest.isFetching}
                            onClick={() => void datasetsRequest.refetch()}
                        />
                    }
                >
                    <ErrorNotice error={datasetsRequest.error} />

                    {datasetsRequest.isPending && <Spinner className='size-6' role='status' aria-label='Loading' />}

                    {datasetsRequest.isSuccess && datasets.length === 0 && (
                        <p className='text-sm text-muted-foreground'>No datasets yet. Upload a file into a folder in the Library.</p>
                    )}

                    {datasets.length > 0 && (
                        <ListView.Root onCard>
                            <ListView.Header>
                                <ListView.Column>Name</ListView.Column>
                                <ListView.Column className='w-36'>Latest version</ListView.Column>
                                <ListView.Column className='w-56'>Last updated</ListView.Column>
                            </ListView.Header>
                            <ListView.Body>
                                {datasets.map(dataset => (
                                    <ListView.Row key={dataset.rid} onClick={() => void navigate(resourceRoute(dataset.type, dataset.rid))}>
                                        <ListView.Cell>
                                            <span className='flex min-w-0 items-center gap-2'>
                                                <ResourceIcon type={dataset.type} size='sm' />
                                                <span className='truncate'>{dataset.name}</span>
                                            </span>
                                        </ListView.Cell>
                                        <ListView.Cell secondary>{number(dataset.lastSequence)}</ListView.Cell>
                                        <ListView.Cell secondary><DateTime value={dataset.updatedAt} /></ListView.Cell>
                                    </ListView.Row>
                                ))}
                            </ListView.Body>
                        </ListView.Root>
                    )}
                </Home.Section>
            </Home.Content>
        </Home.Root>
    )
}
