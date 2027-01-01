import type { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ObjectSelectorLocalSDK } from '..'
import { reducers } from '../reducers'

// The panel showing one object's properties.
export class DetailsActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions.Details')



    public inspect(item: Ontology.Object.Meta): void {
        this.sdk.setState(state => reducers.inspect(state, item))
    }



    public toggle(): void {
        this.sdk.setState(state => reducers.toggleDetails(state))
    }
}
