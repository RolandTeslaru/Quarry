import type { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ObjectSelectorLocalSDK } from '..'

// The panel showing one object's properties.
export class DetailsActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions.Details')



    public inspect(item: Ontology.Object.Meta): void {

        if (!this.sdk.state.multiple)
            this.sdk.actions.selection.choose([item], true)

        this.sdk.setState(state => {
            state.inspected   = item
            state.detailsOpen = true
        })
    }



    public toggle(): void {
        this.sdk.setState(state => {
            state.detailsOpen = !state.detailsOpen
        })
    }
}
