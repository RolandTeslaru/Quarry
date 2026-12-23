import type { Library } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { CreateResourceDialog } from '@/SDKs/LibrarySDK/dialogs/create-resource-dialog'
import { DossierSDK } from '../sdk'

export function openCreateDossierDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-dossier', dialog => (
        <CreateResourceDialog
            dialog={dialog}
            title='New dossier'
            parentRid={args.parentRid}
            create={request => DossierSDK.actions.create(request)}
        />
    ))
}
