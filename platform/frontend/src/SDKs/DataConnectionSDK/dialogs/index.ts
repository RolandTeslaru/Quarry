import { openCreateSourceDialog, openSourceGalleryDialog } from './source-dialogs'
import { openCreateSyncDialog } from './sync-dialogs'

// By what they're about, as the actions are: DataConnectionSDK.dialogs.source.openGallery().
export function _createDataConnectionDialogs_() {
    return {
        source: {
            openGallery: openSourceGalleryDialog,
            openCreate:  openCreateSourceDialog,
        },
        sync: {
            openCreate: openCreateSyncDialog,
        },
    }
}

export type _DataConnectionSDKDialogs = ReturnType<typeof _createDataConnectionDialogs_>
