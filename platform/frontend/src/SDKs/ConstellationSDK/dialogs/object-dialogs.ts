import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ConstellationSDK } from '../sdk'



export function openObjectSelector() {
    OntologySDK.dialogs.object.openSelector({
        actionLabel: 'Add to canvas',
        onSelect:    objects => ConstellationSDK.actions.document.addMany(objects.map(object => object.rid)),
    })
}
