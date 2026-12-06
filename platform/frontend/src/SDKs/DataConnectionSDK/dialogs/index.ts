import { openCreateSourceDialog, openSourceGalleryDialog } from './source-dialogs'
import { openCreateSyncDialog, openDeleteSyncDialog } from './sync-dialogs'

// By what they're about, as the actions are: DataConnectionSDK.dialogs.source.openGallery().
export function _createDataConnectionDialogs_() {
    return {
        source: {
            openGallery: openSourceGalleryDialog,
            openCreate:  openCreateSourceDialog,
        },
        sync: {
            openCreate: openCreateSyncDialog,
            openDelete: openDeleteSyncDialog,
        },
    }
}

export type _DataConnectionSDKDialogs = ReturnType<typeof _createDataConnectionDialogs_>
