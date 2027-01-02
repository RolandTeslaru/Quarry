import { openCreateWorkspaceDialog } from './workspace-dialogs'

// By what they're about, as the actions are: CodeWorkspaceSDK.dialogs.workspace.openCreate().
export function _createCodeWorkspaceDialogs_() {
    return {
        workspace: {
            openCreate: openCreateWorkspaceDialog,
        },
    }
}

export type _CodeWorkspaceSDKDialogs = ReturnType<typeof _createCodeWorkspaceDialogs_>
