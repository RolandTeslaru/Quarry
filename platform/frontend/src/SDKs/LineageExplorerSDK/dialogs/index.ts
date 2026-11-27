import { openCreateExplorationDialog } from './exploration-dialogs'
import { openAddResourceDialog } from './resource-dialogs'

// By what they're about, as the actions are: LineageExplorerSDK.dialogs.exploration.openCreate().
export function _createLineageExplorerDialogs_() {
    return {
        exploration: {
            openCreate: openCreateExplorationDialog,
        },
        resource: {
            openAdd: openAddResourceDialog,
        },
    }
}

export type _LineageExplorerSDKDialogs = ReturnType<typeof _createLineageExplorerDialogs_>
