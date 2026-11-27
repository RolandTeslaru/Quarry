import { openCreateSourceDialog } from './source-dialogs'
import { openCreateSyncDialog } from './sync-dialogs'

// By what they're about, as the actions are: DataConnectionSDK.dialogs.source.openCreate().
export function _createDataConnectionDialogs_() {
    return {
        source: {
            openCreate: openCreateSourceDialog,
        },
        sync: {
            openCreate: openCreateSyncDialog,
        },
    }
}

export type _DataConnectionSDKDialogs = ReturnType<typeof _createDataConnectionDialogs_>
