import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { LineageExplorerSDK } from '../sdk'

/** Datasets, sources and object types from the Library, onto the canvas: the toolbar's Add and the empty canvas's. */
export function openAddResourceDialog() {
    LibrarySDK.dialogs.resource.openSelector({
        accept:   ['dataset', 'source', 'object-type'],
        multiple: true,
        onSelect: rids => {
            const { resources } = LibrarySDK.state

            void LineageExplorerSDK.actions.graph.addResources(rids.map(rid => resources[rid]))
        },
    })
}
