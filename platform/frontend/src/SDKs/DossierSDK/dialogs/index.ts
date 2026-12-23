import { openCreateDossierDialog } from './dossier-dialogs'

export function _createDossierDialogs_() {
    return {
        dossier: {
            openCreate: openCreateDossierDialog,
        },
    }
}

export type _DossierSDKDialogs = ReturnType<typeof _createDossierDialogs_>
