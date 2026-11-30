import { openCreateCredentialDialog, openCredentialGalleryDialog } from './credential-dialogs'
import { openEditCredentialValuesDialog } from './credential-values-dialog'

// By what they're about, as the actions are: KeychainSDK.dialogs.credential.openCreate().
export function _createKeychainDialogs_() {
    return {
        credential: {
            openGallery:    openCredentialGalleryDialog,
            openCreate:     openCreateCredentialDialog,
            openEditValues: openEditCredentialValuesDialog,
        },
    }
}

export type _KeychainSDKDialogs = ReturnType<typeof _createKeychainDialogs_>
