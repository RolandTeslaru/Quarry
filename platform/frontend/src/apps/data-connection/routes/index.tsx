import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { DataConnection } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { DataConnectionSDK } from '@/SDKs/DataConnectionSDK/sdk'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { DataListView } from '@/components/DataListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { SourceArray } from '../components/SourceArray'

/** The home's tabs: Recent is the default; All sources lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface DataConnectionSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/data-connection/')({
    validateSearch: (search: Record<string, unknown>): DataConnectionSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: DataConnectionHome,
})

/** Data Connection's home: the sources you opened recently, newest first, or every one you can see. */
function DataConnectionHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const sources = DataListView.useList(DataConnection.API.Source.List.Request)

    const { queryKey } = view === 'all'
        ? DataConnectionSDK.query.sources
        : AuditSDK.query.recents('data-connection')

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            sources.search('')

        void navigate({ to: '/data-connection', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

    return (
        <Home.Root>
            <Home.Header artwork={<SourceArray />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Data Connection home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All sources</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void DataConnectionSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={sources}
                                placeholder='Search sources…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => DataConnectionSDK.dialogs.source.openGallery()}>
                                New source
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && <Home.Recents />}
                        {view === 'all' && <SourcesView list={sources} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

const COLUMNS: DataListView.Column<DataConnection.API.Source.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Source type', className: 'w-48' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-56' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface SourcesViewProps {
    list: DataListView.List<DataConnection.API.Source.List.Request>
}

/** Every source the user can see, with its source type and when it last changed. */
function SourcesView({ list }: SourcesViewProps) {
    const navigate = useNavigate()

    const [definitions, [request]] = DataConnectionSDK.useWith(
        state => state.definitions,
        query => [query.source.list(list.params), query.source.listDefinitions],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='All sources'
                request={request}
                columns={COLUMNS}
                empty='No sources yet. Connect one with New source.'
            >
                {source => (
                    <ListView.Row key={source.rid} onClick={() => void navigate(resourceRoute(source.type, source.rid))}>
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type={source.type} size='sm' />
                                <span className='truncate'>{source.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{definitions[source.definitionId]?.displayName ?? source.definitionId}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={source.updatedAt} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <ResourceMenu.RowMenu resource={source} onOpen={() => void navigate(resourceRoute(source.type, source.rid))} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}
