import { openExecuteActionDialog, openTrashActionTypeDialog } from './action-type-dialogs'
import { openCreateActionTypeDialog } from './ActionTypeWizard'
import { openCreateLinkTypeDialog, openTrashLinkTypeDialog } from './link-type-dialogs'
import { openObjectSelectorDialog } from './object-selector-dialog'
import { openCreateObjectTypeDialog, openTrashObjectTypeDialog } from './object-type-dialogs'

// By what they're about, as the actions are: OntologySDK.dialogs.objectType.openCreate().
export function _createOntologyDialogs_() {
    return {
        object: {
            openSelector: openObjectSelectorDialog,
        },
        objectType: {
            openCreate: openCreateObjectTypeDialog,
            openTrash:  openTrashObjectTypeDialog,
        },
        linkType: {
            openCreate: openCreateLinkTypeDialog,
            openTrash:  openTrashLinkTypeDialog,
        },
        actionType: {
            openCreate:  openCreateActionTypeDialog,
            openExecute: openExecuteActionDialog,
            openTrash:   openTrashActionTypeDialog,
        },
    }
}

export type _OntologySDKDialogs = ReturnType<typeof _createOntologyDialogs_>
