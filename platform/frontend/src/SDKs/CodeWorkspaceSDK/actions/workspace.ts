import { CodeWorkspace, type Library, type Platform } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { CodeWorkspaceSDKImpl } from '../sdk'

/** `CodeWorkspaceSDK.actions.workspace` */
export class WorkspaceActions extends ActionGroup<CodeWorkspaceSDKImpl> {

    protected readonly log = log.withContext('CodeWorkspace.Actions.Workspace')

    /** The workspace's page opening in an app — its route's loader, on enter: it, and the open recorded (audit). */
    public async open(
        rid:         CodeWorkspace.Rid,
        application: Platform.Application.Id,
        signal:      AbortSignal,
    ): Promise<CodeWorkspace.API.Open.Response> {
        const data = await CodeWorkspace.API.open(api, rid, { application })

        // The user went elsewhere meanwhile: another workspace may be the open one by now.
        if (signal.aborted)
            return data

        this.sdk.setState({
            workspace:       data.workspace,
            checkRuns:       {},
            checkRunHistory: null,
        })

        this.sdk.seedQuery(query => query.workspace.get(rid), { workspace: data.workspace })

        void AuditSDK.invalidate(AuditSDK.query.recents(application))

        return data
    }

    /** This workspace's page closed (the route's onLeave) — only if it's still the open one. */
    public close(rid: CodeWorkspace.Rid): void {
        // Switching workspaces can enter the new one before leaving the old: never close the newer.
        if (this.sdk.state.workspace?.rid !== rid)
            return

        this.sdk.setState({
            workspace:       null,
            checkRuns:       {},
            checkRunHistory: null,
        })
    }

    public listTemplates(): Promise<CodeWorkspace.API.ListTemplates.Response> {
        return CodeWorkspace.API.listTemplates(api)
    }

    public list(request: CodeWorkspace.API.List.Request): Promise<CodeWorkspace.API.List.Response> {
        return CodeWorkspace.API.list(api, request)
    }

    public async get(rid: CodeWorkspace.Rid): Promise<CodeWorkspace.API.Get.Response> {
        const data = await CodeWorkspace.API.get(api, rid)

        this.sdk.setState(state => {
            if (state.workspace?.rid === rid)
                state.workspace = data.workspace
        })

        return data
    }

    public async create(request: CodeWorkspace.API.Create.Request): Promise<CodeWorkspace> {
        try {
            const { workspace } = await CodeWorkspace.API.create(api, request)

            await LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.parentRid))
            await this.sdk.invalidate(this.sdk.query.workspaces)

            return workspace
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the workspace", { description: errorMessage(error) })

            throw error
        }
    }

    /** Through the Library, which refuses a name a sibling has (the dialog shows why); then in this app's lists too. */
    public async rename(workspace: Library.Resource.Base, request: Library.API.Resource.Rename.Request): Promise<void> {
        await LibrarySDK.actions.resource.rename(workspace, request)

        this.sdk.setState(state => {
            if (state.workspace?.rid === workspace.rid)
                state.workspace.name = request.name
        })

        await this.sdk.invalidate(this.sdk.query.workspaces)
    }

    /** Into the Library's trash, which reports how it went; then out of this app's lists. */
    public async trash(workspace: Library.Resource.Base): Promise<void> {
        await LibrarySDK.actions.resource.trash(workspace)

        await this.sdk.invalidate(this.sdk.query.workspaces)
    }
}
