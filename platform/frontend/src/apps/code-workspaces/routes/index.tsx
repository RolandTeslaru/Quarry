import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { CodeWorkspaceIllustration, Icon } from '@quarry/standard-ui/icons'
import type { CodeWorkspace } from '@quarry/shared/domain'
import { Home } from '@/AppKit'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { CodeWorkspaceSDK } from '@/SDKs/CodeWorkspaceSDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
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

/**
 * Code Workspaces' home: one workspaces table, two tabs — the ones you opened
 * recently, newest first, or every one you can see.
 */
function CodeWorkspacesHome() {
    const navigate = useNavigate()
    const view: HomeView = Route.useSearch().view ?? 'recent'

    const [, [workspacesRequest, templatesRequest]] = CodeWorkspaceSDK.useWith(
        () => null,
        query => [query.workspaces, query.templates],
    )

    const [, [recentsRequest]] = AuditSDK.useWith(
        () => null,
        query => [{ ...query.recents('code-workspaces'), enabled: view === 'recent' }],
    )

    const all       = workspacesRequest.data?.workspaces ?? []
    const templates = templatesRequest.data?.templates ?? {}

    // Recents are library rows; the table needs the workspaces themselves (their template) — by rid.
    const workspaceByRid = Object.fromEntries(all.map(workspace => [workspace.rid, workspace]))

    const workspaces = view === 'all'
        ? all
        : (recentsRequest.data?.recents ?? []).flatMap(recent => workspaceByRid[recent.resource.rid] ?? [])

    // The open tab's list.
    const listRequest = view === 'all' ? workspacesRequest : recentsRequest
    const pending = listRequest.isPending || workspacesRequest.isPending
    const loaded = listRequest.isSuccess && workspacesRequest.isSuccess

    function openView(next: string) {
        void navigate({ to: '/code-workspaces', search: next === 'all' ? { view: 'all' } : {} })
    }

    function refresh() {
        void workspacesRequest.refetch()

        if (view === 'recent')
            void recentsRequest.refetch()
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
                            loading={listRequest.isFetching || workspacesRequest.isFetching}
                            onClick={refresh}
                        />
                        <Home.Actions>
                            <Button intent='success' icon='plus' onClick={() => CodeWorkspaceSDK.dialogs.workspace.openCreate()}>
                                New workspace
                            </Button>
                        </Home.Actions>
                    </Home.Toolbar>

                    <div className='flex flex-col gap-3 px-6 py-5'>
                        <ErrorNotice error={listRequest.error ?? workspacesRequest.error ?? templatesRequest.error} />

                        {pending && <Spinner className='size-6' role='status' aria-label='Loading' />}

                        {loaded && workspaces.length === 0 && (
                            <p className='text-sm text-muted-foreground'>
                                {view === 'all' ? 'No workspaces yet. Create one with New workspace.' : 'Nothing opened yet. Workspaces you open show up here.'}
                            </p>
                        )}

                        {workspaces.length > 0 && <WorkspacesTable workspaces={workspaces} templates={templates} />}
                    </div>
                </Tabs.Root>
            </Home.Content>
        </Home.Root>
    )
}

interface WorkspacesTableProps {
    workspaces: CodeWorkspace[]
    templates:  CodeWorkspace.API.ListTemplates.Response['templates']
}

/** Workspaces, with their template and when they last changed — the same table for both tabs. */
function WorkspacesTable({ workspaces, templates }: WorkspacesTableProps) {
    const navigate = useNavigate()

    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-48'>Template</ListView.Column>
                <ListView.Column className='w-44'>Last updated</ListView.Column>
                <ListView.Column className='w-14'><span className='sr-only'>Actions</span></ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {workspaces.map(workspace => (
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
                ))}
            </ListView.Body>
        </ListView.Root>
    )
}

interface WorkspaceMenuProps {
    workspace: CodeWorkspace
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
