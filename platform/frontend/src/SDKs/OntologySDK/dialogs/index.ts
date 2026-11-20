import { openExecuteActionDialog, openTrashActionTypeDialog } from './action-type-dialogs'
import { openCreateActionTypeDialog } from './ActionTypeWizard'
import { openCreateLinkTypeDialog } from './link-type-dialogs'
import { openCreateObjectTypeDialog } from './object-type-dialogs'

export function _createOntologyDialogs_() {
    return {
        openCreateObjectType: openCreateObjectTypeDialog,
        openCreateLinkType:   openCreateLinkTypeDialog,
        openCreateActionType: openCreateActionTypeDialog,
        openExecuteAction:    openExecuteActionDialog,
        openTrashActionType:  openTrashActionTypeDialog,
    }
}

export type _OntologySDKDialogs = ReturnType<typeof _createOntologyDialogs_>
