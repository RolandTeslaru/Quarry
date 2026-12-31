import { useIsFetching } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { CodeWorkspaceIllustration, Icon } from '@quarry/standard-ui/icons'
import { CodeWorkspace, type Library } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { CodeWorkspaceSDK } from '@/SDKs/CodeWorkspaceSDK/sdk'
import { DataListView } from '@/components/DataListView'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DateTime } from '@/components/DateTime'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ListView } from '@/components/ListView'
import { CodeReview } from '../components/CodeReview'

/** The home's tabs: Recent is the default; All workspaces lives in `?view=all`. */
type HomeView = 'recent' | 'all'

interface CodeWorkspacesSearch {
    view?: Exclude<HomeView, 'recent'>
}

export const Route = createFileRoute('/_shell/code-workspaces/')({
    validateSearch: (search: Record<string, unknown>): CodeWorkspacesSearch =>
        search.view === 'all' ? { view: 'all' } : {},
    component: CodeWorkspacesHome,
})

/** Code Workspaces' home: the workspaces you opened recently, newest first, or every one you can see. */
function CodeWorkspacesHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    // Here, not in its tab: its search is in the toolbar.
    const workspaces = DataListView.useList(CodeWorkspace.API.List.Request)

    const { queryKey } = view === 'all'
        ? CodeWorkspaceSDK.query.workspaces
        : AuditSDK.query.recents('code-workspaces')

    const fetching = useIsFetching({ queryKey }) > 0

    // Recent isn't searched: going back to it clears the search.
    function openView(next: string) {
        if (next === 'recent')
            workspaces.search('')

        void navigate({ to: '/code-workspaces', search: next === 'all' ? { view: 'all' } : {} })
    }

    function openResults(query: string) {
        if (query && view === 'recent')
            openView('all')
    }

    return (
        <Home.Root>
            <Home.Header artwork={<CodeReview />}>
                <Home.Logo>
                    {/* The brick isometric — the one place it isn't seen from the front. */}
                    <CodeWorkspaceIllustration style={{ width: 88, height: 88 }} />
                </Home.Logo>
                <Home.PreTitle />
                <Home.Title />
                <Home.TitleDescription />
            </Home.Header>

            <Home.Content>
                <Tabs.Root value={view} onValueChange={openView} className='gap-0'>
                    <Home.Toolbar>
                        <Tabs.List aria-label='Code Workspaces home'>
                            <Tabs.Trigger value='recent'>Recent</Tabs.Trigger>
                            <Tabs.Trigger value='all'>All workspaces</Tabs.Trigger>
                        </Tabs.List>
                        <Button
                            variant='minimal'
                            icon='refresh'
                            aria-label='Refresh'
                            loading={fetching}
                            onClick={() => void CodeWorkspaceSDK.invalidate({ queryKey })}
                        />
                        <Home.Actions>
                            <DataListView.Search
                                list={workspaces}
                                placeholder='Search workspaces…'
                                className='w-56'
                                onSearch={openResults}
                            />
                            <Button intent='success' icon='plus' onClick={() => CodeWorkspaceSDK.dialogs.workspace.openCreate()}>
                                New workspace
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <Home.Body>
                        {view === 'recent' && (
                            <Home.Recents menu={workspace => <WorkspaceMenu workspace={workspace} />} />
                        )}
                        {view === 'all' && <WorkspacesView list={workspaces} />}
                    </Home.Body>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

const COLUMNS: DataListView.Column<CodeWorkspace.API.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Template', className: 'w-48' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-44' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface WorkspacesViewProps {
    list: DataListView.List<CodeWorkspace.API.List.Request>
}

/** Every workspace the user can see, with its template and when it last changed. */
function WorkspacesView({ list }: WorkspacesViewProps) {
    const navigate = useNavigate()

    const [, [request, templatesRequest]] = CodeWorkspaceSDK.useWith(
        () => null,
        query => [query.workspace.list(list.params), query.workspace.listTemplates],
    )

    const templates = templatesRequest.data?.templates ?? {}

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='All workspaces'
                items={request.data?.workspaces}
                columns={COLUMNS}
                empty='No workspaces yet. Create one with New workspace.'
            >
                {workspace => (
                    <ListView.Row key={workspace.rid} onClick={() => void navigate(resourceRoute(workspace.type, workspace.rid))}>
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type={workspace.type} size='sm' />
                                <span className='truncate'>{workspace.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{templates[workspace.templateId]?.displayName ?? workspace.templateId}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={workspace.updatedAt} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <WorkspaceMenu workspace={workspace} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

interface WorkspaceMenuProps {
    workspace: Library.Resource.Base
}

/** What a row offers: opening it, renaming it, and trashing it. */
function WorkspaceMenu({ workspace }: WorkspaceMenuProps) {
    const navigate = useNavigate()

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${workspace.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item onSelect={() => void navigate(resourceRoute(workspace.type, workspace.rid))}>
                    <Icon name='document-open' />
                    Open
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={() => CodeWorkspaceSDK.dialogs.workspace.openRename(workspace)}>
                    <Icon name='edit' />
                    Rename…
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => CodeWorkspaceSDK.dialogs.workspace.openTrash(workspace)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}
