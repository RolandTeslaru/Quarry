import { openCreateExplorationDialog } from './exploration-dialogs'

export function _createObjectExplorerDialogs_() {
    return {
        exploration: {
            openCreate: openCreateExplorationDialog,
        },
    }
}

export type _ObjectExplorerSDKDialogs = ReturnType<typeof _createObjectExplorerDialogs_>
