import type { Library } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { CreateResourceDialog } from '@/SDKs/LibrarySDK/dialogs/create-resource-dialog'
import { ObjectExplorerSDK } from '../sdk'

export function openCreateExplorationDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-object-exploration', dialog => (
        <CreateResourceDialog
            dialog={dialog}
            title='New object exploration'
            parentRid={args.parentRid}
            create={request => ObjectExplorerSDK.actions.exploration.create(request)}
        />
    ))
}
