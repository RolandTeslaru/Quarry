import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { DataConnectionIllustration } from '@quarry/standard-ui/icons'
import type { DataConnection } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { DataConnectionSDK } from '@/SDKs/DataConnectionSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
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

/**
 * Data Connection's home: one sources table, two tabs — the ones you opened
 * recently, newest first, or every one you can see.
 */
function DataConnectionHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    const [definitions, [sourcesRequest, definitionsRequest]] = DataConnectionSDK.useWith(
        state => state.definitions,
        query => [query.sources, query.definitions],
    )

    const [, [recentsRequest]] = AuditSDK.useWith(
        () => null,
        query => [{ ...query.recents('data-connection'), enabled: view === 'recent' }],
    )

    const all = sourcesRequest.data?.sources ?? []

    // Recents are library rows; the table needs the sources themselves (their type) — by rid.
    const sourceByRid = Object.fromEntries(all.map(source => [source.rid, source]))

    const sources = view === 'all'
        ? all
        : (recentsRequest.data?.recents ?? []).flatMap(recent => sourceByRid[recent.resource.rid] ?? [])

    // The open tab's list.
    const listRequest = view === 'all' ? sourcesRequest : recentsRequest
    const pending = listRequest.isPending || sourcesRequest.isPending
    const loaded = listRequest.isSuccess && sourcesRequest.isSuccess

    function openView(next: string) {
        void navigate({ to: '/data-connection', search: next === 'all' ? { view: 'all' } : {} })
    }

    function refresh() {
        void sourcesRequest.refetch()

        if (view === 'recent')
            void recentsRequest.refetch()
    }

    return (
        <Home.Root>
            <Home.Header artwork={<SourceArray />}>
                <Home.Logo>
                    {/* The shaded stack — the app icon is the flat one. */}
                    <DataConnectionIllustration style={{ width: 72, height: 72 }} />
                </Home.Logo>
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
                            loading={listRequest.isFetching || sourcesRequest.isFetching}
                            onClick={refresh}
                        />
                        <Home.Actions>
                            <Button intent='success' icon='plus' onClick={() => DataConnectionSDK.dialogs.source.openGallery()}>
                                New source
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <div className='flex flex-col gap-3 px-6 py-5'>
                        <ErrorNotice error={listRequest.error ?? sourcesRequest.error ?? definitionsRequest.error} />

                        {pending && <Spinner className='size-6' role='status' aria-label='Loading' />}

                        {loaded && sources.length === 0 && (
                            <p className='text-sm text-muted-foreground'>
                                {view === 'all' ? 'No sources yet. Connect one with New source.' : 'Nothing opened yet. Sources you open show up here.'}
                            </p>
                        )}

                        {sources.length > 0 && <SourcesTable sources={sources} definitions={definitions} />}
                    </div>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface SourcesTableProps {
    sources:     DataConnection.Source[]
    definitions: DataConnectionSDK.State['definitions']
}

/** Sources, with their source type and when they last changed — the same table for both tabs. */
function SourcesTable({ sources, definitions }: SourcesTableProps) {
    const navigate = useNavigate()

    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-48'>Source type</ListView.Column>
                <ListView.Column className='w-56'>Last updated</ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {sources.map(source => (
                    <ListView.Row key={source.rid} onClick={() => void navigate(resourceRoute(source.type, source.rid))}>
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type={source.type} size='sm' />
                                <span className='truncate'>{source.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{definitions[source.definitionId]?.displayName ?? source.definitionId}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={source.updatedAt} /></ListView.Cell>
                    </ListView.Row>
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}
