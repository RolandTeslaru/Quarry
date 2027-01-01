import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { errorMessage } from '@/SDKs/api'
import type { ObjectSelectorLocalSDK } from '..'
import type { Operator } from '../conditions'

export class ConditionActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions.Condition')



    // The property a condition is on: the key of the one object type it's limited to.
    public async loadProperty(): Promise<void> {

        const { options, selectors } = this.sdk.state

        const rid = selectors.objectTypeRid(this.sdk.state)

        if (!options.conditions || !rid)
            return

        try {
            const { primaryKey } = await OntologySDK.fetch(OntologySDK.query.objectType.get(rid))

            this.sdk.setState(state => {
                state.condition.property = primaryKey
            })
        }
        catch (error) {
            this.sdk.setState(state => {
                state.condition.error = errorMessage(error)
            })
        }
    }



    public changeOperator(operator: Operator): void {
        this.sdk.setState(state => {
            state.currentTab         = 'all'
            state.condition.operator = operator
            state.inspected          = null
        })
    }
}
