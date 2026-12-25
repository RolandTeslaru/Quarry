import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Dossier } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { DossierSDK } from '@/SDKs/DossierSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ResourceTable } from '@/components/ResourceTable'
import { dossierApp } from '../definition'

/** The home's tabs: Recent is the default; All dossiers lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface DossierSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/dossier/')({
    validateSearch: (search: Record<string, unknown>): DossierSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: DossierHome,
})

/** Dossier's home: the dossiers you opened recently, newest first, or every one you can see. */
function DossierHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const dossiers = DataListView.useList(Dossier.API.List.Request)

    const { queryKey } = view === 'all'
        ? DossierSDK.query.dossiers
        : AuditSDK.query.recents(dossierApp.id)

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            dossiers.search('')

        void navigate({ to: '/dossier', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

    return (
        <Home.Root>
            <Home.Header>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Dossier home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All dossiers</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void DossierSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={dossiers}
                                placeholder='Search dossiers…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => DossierSDK.dialogs.dossier.openCreate()}>
                                New dossier
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && <Home.Recents />}
                        {view === 'all' && <DossiersView list={dossiers} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface DossiersViewProps {
    list: DataListView.List<Dossier.API.List.Request>
}

/** Every dossier the user can see. */
function DossiersView({ list }: DossiersViewProps) {
    const [, [request]] = DossierSDK.useWith(
        () => null,
        query => [query.dossierPage(list.params)],
    )

    return (
        <ResourceTable
            list={list}
            request={request}
            resources={request.data?.dossiers}
            noun='dossiers'
            empty='No dossiers yet. Start one with New dossier.'
        />
    )
}
