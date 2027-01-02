import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { FolderIllustration } from '@quarry/standard-ui/icons'
import { Audit, type Library } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { LibraryExplorer } from '@/SDKs/LibrarySDK/ui/LibraryExplorer'
import { DataListView } from '@/components/DataListView'
import { resourceDialog, resourceRoute } from '@/routes/shell.layout/components/apps'
import { libraryApp } from '../definition'
import { ProjectCards } from '../components/ProjectCards'
import { CardCatalogue } from '../components/CardCatalogue'

/** The home's tabs: Projects is the default; Recents lives in `?view=recents`. */
type HomeView = 'projects' | 'recents'

interface LibrarySearch {
    view?: Exclude<HomeView, 'projects'>
}

export const Route = createFileRoute('/_shell/library/')({
    validateSearch: (search: Record<string, unknown>): LibrarySearch => {
        if (search.view === 'recents')
            return { view: search.view }

        return {}
    },
    component: LibraryRoute,
})

function LibraryRoute() {
    const { view } = Route.useSearch()

    return <LibraryHome view={view ?? 'projects'} />
}

interface LibraryHomeProps {
    view: HomeView
}

/** The Library's home: every project you can see, and — a tab away — what you opened recently. */
function LibraryHome({ view }: LibraryHomeProps) {
    const navigate = useNavigate()

    // Here, not in its tab: its search is in the toolbar.
    const recents = DataListView.useList(Audit.API.AccessEvent.Recents.Request, { application: libraryApp.id })

    function openProject(rid: Library.Resource.Rid | null) {
        if (rid)
            void navigate({ to: '/library/$rid', params: { rid } })
    }

    // In its app's dialog, over the Library, if it opens in one; else at its app's route.
    function openItem(resource: Library.Resource.Base) {
        const openDialog = resourceDialog(resource.type)

        if (openDialog)
            void openDialog(resource.rid)
        else
            void navigate(resourceRoute(resource.type, resource.rid))
    }

    function openView(next: string) {
        void navigate({ to: '/library', search: next === 'recents' ? { view: 'recents' } : {} })
    }

    return (
        <LibraryExplorer.Root storageKey='explorer' cwd={null} setCwd={openProject} onItemClick={openItem}>
            <Home.Root>
                <Home.Header artwork={<CardCatalogue />}>
                    <Home.Logo>
                        {/* The shaded folder — the app icon is the flat one. */}
                        <FolderIllustration style={{ width: 72, height: 72 }} />
                    </Home.Logo>
                    <Home.PreTitle />
                    <Home.Title />
                    <Home.TitleDescription />
                </Home.Header>

                <Home.Content>
                    <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                        <Home.Toolbar>
                            <Tabs.List aria-label='Library home'>
                                <Tabs.Trigger value='projects'>Projects</Tabs.Trigger>
                                <Tabs.Trigger value='recents'>Recents</Tabs.Trigger>
                            </Tabs.List>
                            <Home.Actions>
                                {view === 'projects' && <LibraryExplorer.View.SearchInput className='w-56' />}
                                {view === 'recents' && (
                                    <DataListView.Search list={recents} placeholder='Search recently opened…' className='w-56' />
                                )}
                                <LibraryExplorer.View.CreateBtn />
                            </Home.Actions>
                        </Home.Toolbar>

                        <Tabs.Content value='projects'>
                            <ProjectCards className='p-6' />
                        </Tabs.Content>

                        <Tabs.Content value='recents'>
                            <Home.Body>
                                <Home.Recents list={recents} showMenu={false} />
                            </Home.Body>
                        </Tabs.Content>
                    </Tabs.Root>
                </Home.Content>
            </Home.Root>
        </LibraryExplorer.Root>
    )
}
