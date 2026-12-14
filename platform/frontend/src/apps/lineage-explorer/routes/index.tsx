import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import type { Library } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { LineageExplorerSDK } from '@/SDKs/LineageExplorerSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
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

    const [, [explorationsRequest]] = LineageExplorerSDK.useWith(
        () => null,
        query => [{ ...query.listExplorations, enabled: view === 'all' }],
    )

    const [, [recentsRequest]] = AuditSDK.useWith(
        () => null,
        query => [{ ...query.recents(lineageExplorerApp.id), enabled: view === 'recent' }],
    )

    const listRequest = view === 'all' ? explorationsRequest : recentsRequest

    const explorations: Library.Resource.Base[] = view === 'all'
        ? explorationsRequest.data?.explorations ?? []
        : (recentsRequest.data?.recents ?? []).map(recent => recent.resource)

    function openView(next: string) {
        void navigate({ to: '/lineage-explorer', search: next === 'all' ? { view: 'all' } : {} })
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
                            loading={listRequest.isFetching}
                            onClick={() => void listRequest.refetch()}
                        />
                        <Home.Actions>
                            <Button intent='success' icon='plus' onClick={() => LineageExplorerSDK.dialogs.exploration.openCreate()}>
                                New exploration
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <div className='flex flex-col gap-3 px-6 py-5'>
                        <ErrorNotice error={listRequest.error} />

                        {listRequest.isPending && <Spinner className='size-6' role='status' aria-label='Loading' />}

                        {listRequest.isSuccess && explorations.length === 0 && (
                            <p className='text-sm text-muted-foreground'>
                                {view === 'all' ? 'No explorations yet. Start one with New exploration.' : 'Nothing opened yet. Explorations you open show up here.'}
                            </p>
                        )}

                        {explorations.length > 0 && <ExplorationsTable explorations={explorations} />}
                    </div>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface ExplorationsTableProps {
    explorations: Library.Resource.Base[]
}

/** Explorations, and when they last changed — the same table for both tabs. */
function ExplorationsTable({ explorations }: ExplorationsTableProps) {
    const navigate = useNavigate()

    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-56'>Last updated</ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {explorations.map(exploration => (
                    <ListView.Row key={exploration.rid} onClick={() => void navigate(resourceRoute(exploration.type, exploration.rid))}>
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type={exploration.type} size='sm' />
                                <span className='truncate'>{exploration.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary><DateTime value={exploration.updatedAt} /></ListView.Cell>
                    </ListView.Row>
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}
