import { createFileRoute, Link, notFound, Outlet, useMatchRoute } from '@tanstack/react-router'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Menubar } from '@quarry/standard-ui/foundations/menubar'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { CodeWorkspace } from '@quarry/shared/domain'
import { App } from '@/AppKit'
import { CodeWorkspaceSDK } from '@/SDKs/CodeWorkspaceSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { IDESessionFrame } from '@/SDKs/CodeWorkspaceSDK/ui/IDESessionFrame'
import { ResourceBreadcrumbs } from '@/components/ResourceBreadcrumbs'
import { useTask } from '@/hooks/useTask'
import { orNotFound } from '@/utils/loader'
import { WORKSPACE_TABS, type WorkspaceTab } from '../../constants'
import { codeWorkspacesApp } from '../../definition'

export const Route = createFileRoute('/_shell/code-workspaces/$rid')({
    params: {
        parse: params => {
            const parsed = CodeWorkspace.Rid.safeParse(params.rid)

            if (!parsed.success)
                throw notFound()

            return { rid: parsed.data }
        },
    },
    // Entering opens the workspace: it and the audit `open` in one request; then its check runs go live
    // until it closes (CodeWorkspaceSDK decides what open means).
    loader: async ({ params, cause, abortController }) => {
        void LibrarySDK.prefetch(LibrarySDK.query.resource.getPath(params.rid))     // the breadcrumbs', not waited for

        // Going from one workspace straight to another is a 'stay'.
        if (cause === 'enter' || CodeWorkspaceSDK.state.workspace?.rid !== params.rid) {
            await orNotFound(
                CodeWorkspaceSDK.actions.workspace.open(params.rid, codeWorkspacesApp.id, abortController.signal),
            )
        }
    },
    // Its SDK imported here, not at the top: onLeave stays in the main bundle with the route tree. The loader
    // loaded it already.
    onLeave: async match => {
        const { CodeWorkspaceSDK } = await import('@/SDKs/CodeWorkspaceSDK/sdk')

        CodeWorkspaceSDK.actions.workspace.close(match.params.rid)
    },
    // The page renders what the loader opened, so neither a hover nor an earlier visit can stand in for it.
    preload: false,
    gcTime: 0,
    component: WorkspaceRoute,
})

function WorkspaceRoute() {
    const rid = CodeWorkspaceSDK.useStore(state => state.workspace?.rid)

    // Leaving closes the workspace while its page may still be mounted; everything under here has one open.
    if (!rid)
        return null

    return <WorkspaceLayout key={rid} />
}

/**
 * The open Code Workspace — the layout around its tabs. The navbar and its tabs are
 * here; so is the user's session — VS Code in the browser — which stays
 * mounted on every tab and is only hidden away from Code, so the editor never
 * reloads (previews run in it — the Quarry extension's ▶ Preview). The other
 * tabs render into the outlet. The IDE menu reconnects the session, or restarts
 * it on a fresh container (after a runtime image rebuild). Preview and Build, on
 * the Code tab, are the IDE's own — they open its transform picker in the editor.
 */
function WorkspaceLayout() {
    const rid = CodeWorkspaceSDK.useStore(state => state.workspace!.rid)
    const tab = useWorkspaceTab()

    // The check runs load here too, so the Checks tab can show one running from any tab.
    const [checkRunning, [sessionRequest]] = CodeWorkspaceSDK.useWith(
        state => Object.values(state.checkRuns).some(run => run.status === 'running'),
        query => [query.session.open(rid), query.checkRun.list(rid)],
    )

    const [restart, withRestart] = useTask()

    const sessionBusy = sessionRequest.isFetching || restart.pending

    return (
        <App.Overlay>
            <App.Nav>
                <App.Nav.Start>
                    <App.Nav.Icon glyph={codeWorkspacesApp.glyph} />
                    <App.Nav.Rows>
                        <ResourceBreadcrumbs rid={rid} />
                        <App.Nav.Menubar>
                            <Menubar.Menu>
                                <Menubar.Trigger>File</Menubar.Trigger>
                                <Menubar.Content>
                                
                                </Menubar.Content>
                            </Menubar.Menu>
                            <Menubar.Menu>
                                <Menubar.Trigger>IDE</Menubar.Trigger>
                                <Menubar.Content>
                                    {/* Starts the session again if it stopped, and reloads the editor with it. */}
                                    <Menubar.Item disabled={sessionBusy} onSelect={() => void sessionRequest.refetch()}>
                                        <Icon name='refresh' />
                                        {sessionRequest.isFetching ? 'Reconnecting…' : 'Reconnect'}
                                    </Menubar.Item>
                                    {/* A fresh container from the current runtime image; the working copy stays. */}
                                    <Menubar.Item
                                        disabled={sessionBusy}
                                        onSelect={withRestart(() => CodeWorkspaceSDK.actions.session.restart())}
                                    >
                                        <Icon name='power' />
                                        {restart.pending ? 'Restarting…' : 'Restart'}
                                    </Menubar.Item>
                                </Menubar.Content>
                            </Menubar.Menu>
                            <Menubar.Menu>
                                <Menubar.Trigger>Help</Menubar.Trigger>
                                <Menubar.Content>
                                
                                </Menubar.Content>
                            </Menubar.Menu>
                        </App.Nav.Menubar>
                    </App.Nav.Rows>

                    <Tabs.Root value={tab} activationMode='manual' className='self-stretch'>
                        <Tabs.List variant='underline' className='h-full! px-4 border-l border-border'>
                            {Object.entries(WORKSPACE_TABS).map(([value, { label, to }]) => (
                                <Tabs.Trigger key={value} value={value} asChild>
                                    <Link to={to} params={{ rid }} className='gap-1.5'>
                                        {label}
                                        {value === 'checks' && checkRunning && <Icon name='spinner' title='A check is running' />}
                                    </Link>
                                </Tabs.Trigger>
                            ))}
                        </Tabs.List>
                    </Tabs.Root>
                </App.Nav.Start>

                {tab === 'code' && (
                    <App.Nav.End>
                        <Button
                            icon='play'
                            disabled={sessionBusy}
                            onClick={() => void CodeWorkspaceSDK.actions.workbench.execute('quarry.preview')}
                        >
                            Preview
                        </Button>
                        <Button
                            icon='anvil'
                            disabled={sessionBusy}
                            onClick={() => void CodeWorkspaceSDK.actions.workbench.execute('quarry.build')}
                        >
                            Build
                        </Button>
                    </App.Nav.End>
                )}
            </App.Nav>

            {/* The IDE doesn't scroll: it fills the content, right under the nav. */}
            <App.Content className='overflow-hidden'>
                <div className={cn('min-h-0 flex-1', tab !== 'code' && 'hidden')}>
                    <IDESessionFrame restarting={restart.pending} />
                </div>

                <Outlet />
            </App.Content>
        </App.Overlay>
    )
}

/** Which tab's route is showing. */
function useWorkspaceTab(): WorkspaceTab {
    const matchRoute = useMatchRoute()
    const tabs = Object.entries(WORKSPACE_TABS)

    return tabs.find(([, { to }]) => matchRoute({ to }))?.[0] ?? 'code'
}
