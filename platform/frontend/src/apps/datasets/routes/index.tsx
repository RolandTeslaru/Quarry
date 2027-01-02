import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { DatasetIllustration } from '@quarry/standard-ui/icons'
import { Dataset } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { DataListView } from '@/components/DataListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { number } from '@/utils/format'
import { datasetsApp } from '../definition'
import { VersionHistory } from '../components/VersionHistory'

/** The home's tabs: Recent is the default; All datasets lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface DatasetsSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/datasets/')({
    validateSearch: (search: Record<string, unknown>): DatasetsSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: DatasetsHome,
})

/** The dataset app's home: the datasets you opened recently, newest first, or every one you can see. */
function DatasetsHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const datasets = DataListView.useList(Dataset.API.List.Request)

    const { queryKey } = view === 'all'
        ? DatasetsSDK.query.datasets
        : AuditSDK.query.recents(datasetsApp.id)

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            datasets.search('')

        void navigate({ to: '/datasets', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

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
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Datasets home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All datasets</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void DatasetsSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={datasets}
                                placeholder='Search datasets…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => DatasetsSDK.dialogs.dataset.openCreateFromFile()}>
                                New dataset
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && <Home.Recents />}
                        {view === 'all' && <DatasetsView list={datasets} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

const COLUMNS: DataListView.Column<Dataset.API.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Latest version', className: 'w-36' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-56' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface DatasetsViewProps {
    list: DataListView.List<Dataset.API.List.Request>
}

/** Every dataset the user can see, with its latest version and when it last changed. */
function DatasetsView({ list }: DatasetsViewProps) {
    const navigate = useNavigate()

    const [, [request]] = DatasetsSDK.useWith(
        () => null,
        query => [query.dataset.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='All datasets'
                request={request}
                columns={COLUMNS}
                empty='No datasets yet. Upload a file with New dataset.'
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
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <ResourceMenu.RowMenu resource={dataset} onOpen={() => void navigate(resourceRoute(dataset.type, dataset.rid))} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}
