import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LineageExplorerSDK } from '../sdk'

/** A dataset or source from the Library, onto the canvas: the toolbar's Add and the empty canvas's. */
export function openAddResourceDialog() {
    LibrarySDK.dialogs.resource.openSelector({
        accept:   ['dataset', 'source'],
        onSelect: resource => LineageExplorerSDK.actions.graph.addResource(resource),
    })
}
