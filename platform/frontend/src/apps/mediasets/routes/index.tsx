import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Mediaset } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { MediasetsSDK } from '@/SDKs/MediasetsSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ResourceTable } from '@/components/ResourceTable'
import { mediasetsApp } from '../definition'
import { ContactSheet } from '../components/ContactSheet'

/** The home's tabs: Recent is the default; All mediasets lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface MediasetSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/mediasets/')({
    validateSearch: (search: Record<string, unknown>): MediasetSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: MediasetHome,
})

/** Mediasets' home: the mediasets you opened recently, newest first, or every one you can see. */
function MediasetHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const mediasets = DataListView.useList(Mediaset.API.List.Request)

    const { queryKey } = view === 'all'
        ? MediasetsSDK.query.mediasets
        : AuditSDK.query.recents(mediasetsApp.id)

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            mediasets.search('')

        void navigate({ to: '/mediasets', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

    return (
        <Home.Root>
            <Home.Header artwork={<ContactSheet />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Mediasets home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All mediasets</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void MediasetsSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={mediasets}
                                placeholder='Search mediasets…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => MediasetsSDK.dialogs.mediaset.openCreate()}>
                                New mediaset
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && <Home.Recents />}
                        {view === 'all' && <MediasetsView list={mediasets} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface MediasetsViewProps {
    list: DataListView.List<Mediaset.API.List.Request>
}

/** Every mediaset the user can see. */
function MediasetsView({ list }: MediasetsViewProps) {
    const [, [request]] = MediasetsSDK.useWith(
        () => null,
        query => [query.mediaset.list(list.params)],
    )

    return (
        <ResourceTable
            list={list}
            request={request}
            resources={request.data?.mediasets}
            noun='mediasets'
            empty='No mediasets yet. Start one with New mediaset.'
        />
    )
}
