import { useRef, useState } from 'react'
import { useInfiniteQuery, useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { AnvilIllustration, Icon, type IconName } from '@quarry/standard-ui/icons'
import { Home } from '@/AppKit'
import { ForgeSDK } from '@/SDKs/ForgeSDK/sdk'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Pagination } from '@/components/Pagination'
import { BuildTable } from '../components/BuildTable'
import { ScheduleTable } from '../components/ScheduleTable'
import { BuildOrder } from '../components/BuildOrder'

// Every Forge query's key starts with it: what Refresh reloads, and what its spinner watches.
const FORGE_KEY = ['forge']

/** The home's tabs: Builds is the default; Schedules lives in `?view=`. */
type HomeView = 'builds' | 'schedules'

interface ForgeSearch {
    view?: Exclude<HomeView, 'builds'>
}

/** What New creates: a schedule, for now. */
const NEW_ITEMS: { icon: IconName; title: string; description: string; open: () => void }[] = [
    {
        icon:        'calendar',
        title:       'Schedule',
        description: 'Builds datasets at set times, or when other datasets change.',
        open:        () => ForgeSDK.dialogs.schedule.openCreate(),
    },
]

export const Route = createFileRoute('/_shell/forge/')({
    validateSearch: (search: Record<string, unknown>): ForgeSearch => {
        if (search.view === 'schedules')
            return { view: search.view }

        return {}
    },
    component: ForgeApp,
})

/** The Forge app: the builds the user can see, newest first, or the schedules that start them. */
function ForgeApp() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'builds'

    const fetching = useIsFetching({ queryKey: FORGE_KEY }) > 0

    function openView(next: string) {
        if (next === 'schedules')
            void navigate({ to: '/forge', search: { view: next } })
        else
            void navigate({ to: '/forge', search: {} })
    }

    function refresh() {
        void ForgeSDK.invalidate({ queryKey: FORGE_KEY })
    }

    return (
        <Home.Root>
            <Home.Header artwork={<BuildOrder />}>
                <Home.Logo>
                    {/* The glossy anvil — the app icon is the flat one. */}
                    <AnvilIllustration style={{ width: 72, height: 72 }} />
                </Home.Logo>
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Forge home'>
                            <Tabs.Trigger value='builds'>Builds</Tabs.Trigger>
                            <Tabs.Trigger value='schedules'>Schedules</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={refresh}
                        />
                        <Home.Actions>
                            <DropdownMenu.Root>
                                <DropdownMenu.Trigger asChild>
                                    <Button intent='success' icon='plus' endIcon='caret-down'>New</Button>
                                </DropdownMenu.Trigger>
                                <DropdownMenu.Content align='end' className='w-72'>
                                    {NEW_ITEMS.map(item => (
                                        <DropdownMenu.Item key={item.title} variant='primary' onSelect={item.open} className='items-start py-1.5'>
                                            <Icon name={item.icon} className='mt-0.5' />
                                            <span className='flex min-w-0 flex-col gap-0.5'>
                                                {item.title}
                                                <span className='text-xs text-muted-foreground'>{item.description}</span>
                                            </span>
                                        </DropdownMenu.Item>
                                    ))}
                                </DropdownMenu.Content>
                            </DropdownMenu.Root>
                        </Home.Actions>
                    </Home.Toolbar>

                    <div className='flex flex-col gap-3 px-6 py-5'>
                        {view === 'builds' && <BuildsView />}
                        {view === 'schedules' && <SchedulesView />}
                    </div>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

/** The builds the user can see, newest first, a page at a time. */
function BuildsView() {
    const buildsRequest = useInfiniteQuery(ForgeSDK.query.builds)

    const [page, setPage] = useState(0)
    const tableRef        = useRef<HTMLDivElement>(null)

    if (buildsRequest.isPending)
        return <Spinner className='size-6' role='status' aria-label='Loading' />

    if (buildsRequest.error)
        return <ErrorNotice error={buildsRequest.error} />

    const { pages } = buildsRequest.data
    const { builds, nextBefore } = pages[page]

    if (builds.length === 0)
        return (
            <Empty
                icon='build'
                title='No builds yet'
                description='Build a dataset and it shows here: what it built, and how it went.'
            />
        )

    async function openPage(next: number) {
        if (next === pages.length) {
            const { isError } = await buildsRequest.fetchNextPage()

            if (isError)
                return
        }

        setPage(next)
        tableRef.current?.scrollIntoView()
    }

    return (
        <div ref={tableRef} className='scroll-mt-16'>
            <BuildTable builds={builds} />
            <Pagination
                offset={page}
                limit={1}
                nextOffset={buildsRequest.isFetchingNextPage ? undefined : nextBefore && page + 1}
                onPage={openPage}
            />
        </div>
    )
}

/** The schedules the user can see, by name. */
function SchedulesView() {
    const [, [schedulesRequest]] = ForgeSDK.useWith(() => null, query => [query.schedules])

    if (schedulesRequest.isPending)
        return <Spinner className='size-6' role='status' aria-label='Loading' />

    if (schedulesRequest.error)
        return <ErrorNotice error={schedulesRequest.error} />

    if (schedulesRequest.data.length === 0)
        return (
            <Empty
                icon='calendar'
                title='No schedules yet'
                description='A schedule builds datasets on its own: at set times, or when other datasets change.'
                action={<Button icon='plus' onClick={() => ForgeSDK.dialogs.schedule.openCreate()}>New schedule</Button>}
            />
        )

    return <ScheduleTable schedules={schedulesRequest.data} />
}
