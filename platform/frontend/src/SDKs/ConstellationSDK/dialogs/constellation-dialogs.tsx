import type { Library } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { CreateResourceDialog } from '@/SDKs/LibrarySDK/dialogs/create-resource-dialog'
import { ConstellationSDK } from '../sdk'

export function openCreateConstellationDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-constellation', dialog => (
        <CreateResourceDialog
            dialog={dialog}
            title='New constellation'
            parentRid={args.parentRid}
            create={request => ConstellationSDK.actions.create(request)}
        />
    ))
}
