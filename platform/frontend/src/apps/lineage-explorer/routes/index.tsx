import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { LineageExplorer } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { LineageExplorerSDK } from '@/SDKs/LineageExplorerSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ResourceTable } from '@/components/ResourceTable'
import { lineageExplorerApp } from '../definition'
import { LiftedPath } from '../components/LiftedPath'

/** The home's tabs: Recent is the default; All explorations lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface LineageExplorerSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/lineage-explorer/')({
    validateSearch: (search: Record<string, unknown>): LineageExplorerSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: LineageExplorerHome,
})

/** Lineage Explorer's home: the explorations you opened recently, newest first, or every one you can see. */
function LineageExplorerHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const explorations = DataListView.useList(LineageExplorer.API.Exploration.List.Request)

    const { queryKey } = view === 'all'
        ? LineageExplorerSDK.query.explorations
        : AuditSDK.query.recents(lineageExplorerApp.id)

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            explorations.search('')

        void navigate({ to: '/lineage-explorer', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

    return (
        <Home.Root>
            <Home.Header artwork={<LiftedPath />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Lineage Explorer home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All explorations</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void LineageExplorerSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={explorations}
                                placeholder='Search explorations…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => LineageExplorerSDK.dialogs.exploration.openCreate()}>
                                New exploration
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && <Home.Recents />}
                        {view === 'all' && <ExplorationsView list={explorations} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface ExplorationsViewProps {
    list: DataListView.List<LineageExplorer.API.Exploration.List.Request>
}

/** Every exploration the user can see. */
function ExplorationsView({ list }: ExplorationsViewProps) {
    const [, [request]] = LineageExplorerSDK.useWith(
        () => null,
        query => [query.exploration.list(list.params)],
    )

    return (
        <ResourceTable
            list={list}
            request={request}
            resources={request.data?.explorations}
            noun='explorations'
            empty='No explorations yet. Start one with New exploration.'
        />
    )
}
