import { openExecuteActionDialog } from './action-type-dialogs'
import { openCreateActionTypeDialog } from './ActionTypeWizard'
import { openCreateLinkTypeDialog } from './link-type-dialogs'
import { openObjectSelectorDialog } from './ObjectSelector'
import { openCreateObjectTypeDialog } from './object-type-dialogs'

// By what they're about, as the actions are: OntologySDK.dialogs.objectType.openCreate().
export function _createOntologyDialogs_() {
    return {
        object: {
            openSelector: openObjectSelectorDialog,
        },
        objectType: {
            openCreate: openCreateObjectTypeDialog,
        },
        linkType: {
            openCreate: openCreateLinkTypeDialog,
        },
        actionType: {
            openCreate:  openCreateActionTypeDialog,
            openExecute: openExecuteActionDialog,
        },
    }
}

export type _OntologySDKDialogs = ReturnType<typeof _createOntologyDialogs_>
