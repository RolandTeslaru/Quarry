import { openExecuteActionDialog, openTrashActionTypeDialog } from './action-type-dialogs'
import { openCreateActionTypeDialog } from './ActionTypeWizard'
import { openCreateLinkTypeDialog } from './link-type-dialogs'
import { openCreateObjectTypeDialog, openEditObjectTypePropertiesDialog } from './object-type-dialogs'

// By what they're about, as the actions are: OntologySDK.dialogs.objectType.openCreate().
export function _createOntologyDialogs_() {
    return {
        objectType: {
            openCreate:         openCreateObjectTypeDialog,
            openEditProperties: openEditObjectTypePropertiesDialog,
        },
        linkType: {
            openCreate: openCreateLinkTypeDialog,
        },
        actionType: {
            openCreate:  openCreateActionTypeDialog,
            openExecute: openExecuteActionDialog,
            openTrash:   openTrashActionTypeDialog,
        },
    }
}

export type _OntologySDKDialogs = ReturnType<typeof _createOntologyDialogs_>
