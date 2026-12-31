import { CodeWorkspace } from '@quarry/shared/domain'
import { keepPreviousData } from '@tanstack/react-query'
import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { BaseSDK } from '../core/BaseSDK'
import { CodeWorkspaceActions } from './actions'
import { _createCodeWorkspaceDialogs_, type _CodeWorkspaceSDKDialogs } from './dialogs'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { observeCodeWorkspace, type CodeWorkspaceObserver, type ObserveOptions as ObserveOptions_ } from './observe'

import CI = CodeWorkspace.CI

const TEMPLATES_STALE_TIME = Infinity

/** A session's URL holds while it runs; reopening is the page's own `refetch`. */
const SESSION_STALE_TIME = Infinity

@SDK('CodeWorkspace')
export class CodeWorkspaceSDKImpl extends BaseSDK<CodeWorkspaceSDK.State> {

    constructor() {
        super()

        // While a workspace is open, its check runs stay live: follow its channel from onOpen to onClose.
        this.observe({
            workspace: {
                onOpen:  workspaceRid => {
                    this.runtime.stopFollowing = this.actions.checkRun.follow(workspaceRid)
                },
                onClose: () => {
                    this.runtime.stopFollowing?.()
                    this.runtime.stopFollowing = null
                },
            },
        }, { immediate: true })
    }

    public readonly runtime = {
        /** Ends following the open workspace's check runs. */
        stopFollowing: null as (() => void) | null,
        /** The IDE's iframe the page is connected to (`actions.workbench.connect`), and the commands it's executing for the page. */
        workbench: null as {
            frame:     HTMLIFrameElement
            origin:    string
            executing: Record<string, (executed: CodeWorkspace.Workbench.Executed) => void>
        } | null,
    }

    public readonly useStore: BaseSDK.Store<CodeWorkspaceSDK.State> = createWithEqualityFn(
        immer<CodeWorkspaceSDK.State>(() => ({
            workspace: null,
            checkRuns: {},
            checkRunHistory: null,
        })),
        shallow,
    )

    public readonly actions: CodeWorkspaceSDK.Actions = new CodeWorkspaceActions(this)

    public readonly dialogs: CodeWorkspaceSDK.Dialogs = _createCodeWorkspaceDialogs_()

    // Sessions are one screen's: query cache only.
    public override readonly query = {
        workspace: {
            listTemplates: {
                queryKey: ['code-workspace', 'templates'] as const,
                queryFn: () => this.actions.workspace.listTemplates(),
                staleTime: TEMPLATES_STALE_TIME,
            },

            /** A page of the workspaces the user can see. The last page stays until the next one is in. */
            list: (request: CodeWorkspace.API.List.Request) => ({
                queryKey:        ['code-workspace', 'workspaces', 'page', request] as const,
                queryFn:         () => this.actions.workspace.list(request),
                staleTime:       0,
                placeholderData: keepPreviousData,
            }),

            get: (rid: CodeWorkspace.Rid) => ({
                queryKey: ['code-workspace', 'workspace', rid] as const,
                queryFn: () => this.actions.workspace.get(rid),
            }),
        },

        /** Every list of workspaces: the key prefix to invalidate after a write. */
        workspaces: {
            queryKey: ['code-workspace', 'workspaces'] as const,
        },

        checkRun: {
            /** The workspace's newest check runs — the Checks tab; older pages through `actions.checkRun.loadOlder`. */
            list: (rid: CodeWorkspace.Rid) => ({
                queryKey: ['code-workspace', 'check-runs', rid] as const,
                queryFn: () => this.actions.checkRun.list(rid),
                // The store drops the runs when the workspace closes: opening it again must read them again.
                gcTime: 0,
            }),
        },

        session: {
            /** The user's session on the workspace: started (or reused) by the code worker. */
            open: (rid: CodeWorkspace.Rid) => ({
                queryKey: ['code-workspace', 'session', rid] as const,
                queryFn: () => this.actions.session.open(rid),
                staleTime: SESSION_STALE_TIME,
                refetchOnWindowFocus: false,
                retry: false,
            }),
        },
    }

    public observe(observer: CodeWorkspaceSDK.Observer, options?: CodeWorkspaceSDK.ObserveOptions): () => void {
        return observeCodeWorkspace(this, observer, options)
    }

    public override cleanup(): void {
        this.setState({
            workspace: null,
            checkRuns: {},
            checkRunHistory: null,
        })
    }
}

export const CodeWorkspaceSDK = SDK.get<CodeWorkspaceSDKImpl>('CodeWorkspace')

export namespace CodeWorkspaceSDK {

    export type State = {
        /** The workspace whose page is open (the route opens it); its check runs are followed live. */
        workspace: CodeWorkspace | null
        /** The open workspace's, by rid: live events look them up. */
        checkRuns: Record<CI.Check.Run.Rid, CI.Check.Run>
        /** The open workspace's loaded check runs, newest first (order matters: a list), and the next page's cursor. */
        checkRunHistory: { rids: CI.Check.Run.Rid[]; nextBefore: CI.Check.Run.Rid | null } | null
    }

    export type Actions = CodeWorkspaceActions
    export type Observer = CodeWorkspaceObserver
    export type ObserveOptions = ObserveOptions_
    export type Dialogs = _CodeWorkspaceSDKDialogs
}
