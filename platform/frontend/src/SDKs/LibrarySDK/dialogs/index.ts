import { openCreateFolderDialog } from './folder-dialogs'
import { openCreateProjectDialog } from './project-dialogs'
import { openLibrarySelectorDialog } from './library-selector-dialog'
import { openPurgeResourcesDialog, openRenameResourceDialog, openTrashResourceDialog } from './resource-dialogs'

// By what they're about, as the actions are: LibrarySDK.dialogs.resource.openSelector().
export function _createLibraryDialogs_() {
    return {
        project: {
            openCreate: openCreateProjectDialog,
        },
        folder: {
            openCreate: openCreateFolderDialog,
        },
        resource: {
            openSelector: openLibrarySelectorDialog,
            openRename:   openRenameResourceDialog,
            openTrash:    openTrashResourceDialog,
            openPurge:    openPurgeResourcesDialog,
        },
    }
}

export type _LibrarySDKDialogs = ReturnType<typeof _createLibraryDialogs_>
