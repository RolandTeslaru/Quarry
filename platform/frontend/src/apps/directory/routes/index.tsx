import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Identity } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { IdentitySDK } from '@/SDKs/IdentitySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { PeopleTable } from '../components/PeopleTable'
import { StaffBadges } from '../components/StaffBadges'

/** The home's tabs: People is the default; Internal accounts lives in `?view=internal`. */
type HomeView = 'people' | 'internal'

interface DirectorySearch {
    view?: Exclude<HomeView, 'people'>
}

export const Route = createFileRoute('/_shell/directory/')({
    validateSearch: (search: Record<string, unknown>): DirectorySearch =>
        search.view === 'internal' ? { view: 'internal' } : {},
    component: DirectoryApp,
})

/** The Directory app: the workspace's people, or the accounts Quarry's services work as, which nobody signs in as. */
function DirectoryApp() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'people'

    // Here, not in their tabs: their searches are in the toolbar.
    const people   = DataListView.useList(Identity.API.Users.List.Request)
    const internal = DataListView.useList(Identity.API.Users.List.Request, { internal: true })

    const fetching = useIsFetching({ queryKey: IdentitySDK.query.users.getAll.queryKey }) > 0

    function openView(next: string) {
        void navigate({ to: '/directory', search: next === 'internal' ? { view: 'internal' } : {} })
    }

    return (
        <Home.Root>
            <Home.Header artwork={<StaffBadges />}>
                <Home.Logo />
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Directory home'>
                            <Tabs.Trigger value='people'>People</Tabs.Trigger>
                            <Tabs.Trigger value='internal'>Internal accounts</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void IdentitySDK.invalidate(IdentitySDK.query.users.getAll)}
                        />
                        <Home.Actions>
                            {view === 'people' && (
                                <DataListView.Search key={view} list={people} placeholder='Search people…' className='w-56' />
                            )}
                            {view === 'internal' && (
                                <DataListView.Search key={view} list={internal} placeholder='Search internal accounts…' className='w-56' />
                            )}
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'people' && <PeopleTable key={view} aria-label='People' list={people} />}
                        {view === 'internal' && <PeopleTable key={view} aria-label='Internal accounts' list={internal} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}
