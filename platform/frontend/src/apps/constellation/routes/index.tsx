import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Constellation } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { ConstellationSDK } from '@/SDKs/ConstellationSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ResourceTable } from '@/components/ResourceTable'
import { constellationApp } from '../definition'
import { ExploreAround } from '../components/ExploreAround'

/** The home's tabs: Recent is the default; All constellations lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface ConstellationSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/constellation/')({
    validateSearch: (search: Record<string, unknown>): ConstellationSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: ConstellationHome,
})

/** Constellation's home: the constellations you opened recently, newest first, or every one you can see. */
function ConstellationHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const constellations = DataListView.useList(Constellation.API.List.Request)

    const { queryKey } = view === 'all'
        ? ConstellationSDK.query.constellations
        : AuditSDK.query.recents(constellationApp.id)

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            constellations.search('')

        void navigate({ to: '/constellation', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

    return (
        <Home.Root>
            <Home.Header artwork={<ExploreAround />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Constellation home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All constellations</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void ConstellationSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={constellations}
                                placeholder='Search constellations…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => ConstellationSDK.dialogs.constellation.openCreate()}>
                                New constellation
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && <Home.Recents />}
                        {view === 'all' && <ConstellationsView list={constellations} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface ConstellationsViewProps {
    list: DataListView.List<Constellation.API.List.Request>
}

/** Every constellation the user can see. */
function ConstellationsView({ list }: ConstellationsViewProps) {
    const [, [request]] = ConstellationSDK.useWith(
        () => null,
        query => [query.constellationPage(list.params)],
    )

    return (
        <ResourceTable
            list={list}
            request={request}
            resources={request.data?.constellations}
            noun='constellations'
            empty='No constellations yet. Start one with New constellation.'
        />
    )
}
