import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LineageExplorerSDK } from '../sdk'

/** Datasets and sources from the Library, onto the canvas: the toolbar's Add and the empty canvas's. */
export function openAddResourceDialog() {
    LibrarySDK.dialogs.resource.openSelector({
        accept:   ['dataset', 'source'],
        multiple: true,
        onSelect: rids => {
            const { resources } = LibrarySDK.state

            void LineageExplorerSDK.actions.graph.addResources(rids.map(rid => resources[rid]))
        },
    })
}
