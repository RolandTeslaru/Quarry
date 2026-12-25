import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DatasetIllustration } from '@quarry/standard-ui/icons'
import { Dataset } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { number } from '@/utils/format'
import { VersionHistory } from '../components/VersionHistory'

const COLUMNS: DataListView.Column<Dataset.API.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Latest version', className: 'w-36' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-56' },
]

export const Route = createFileRoute('/_shell/datasets/')({
    component: DatasetsHome,
})

/** The dataset app's home: the datasets the user can see, a page at a time. */
function DatasetsHome() {
    const navigate = useNavigate()

    const list = DataListView.useList(Dataset.API.List.Request)

    const [, [datasetsRequest]] = DatasetsSDK.useWith(
        () => null,
        query => [query.datasets(list.params)],
    )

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
                    <DataListView.Root list={list} request={datasetsRequest}>
                        <DataListView.Toolbar>
                            <DataListView.Search placeholder='Search datasets…' />
                        </DataListView.Toolbar>

                        <DataListView.Table
                            onCard
                            aria-label='Datasets'
                            items={datasetsRequest.data?.datasets}
                            columns={COLUMNS}
                            empty='No datasets yet. Upload a file into a folder in the Library.'
                        >
                            {dataset => (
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
                            )}
                        </DataListView.Table>

                        <DataListView.Pagination />
                    </DataListView.Root>
                </Home.Section>
            </Home.Content>
        </Home.Root>
    )
}
