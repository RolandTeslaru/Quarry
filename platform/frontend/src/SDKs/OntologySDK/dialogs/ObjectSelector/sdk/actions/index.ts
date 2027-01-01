import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ObjectSelectorLocalSDK } from '..'
import { ConditionActions } from './condition'
import { DetailsActions } from './details'
import { SelectionActions } from './selection'
import { ViewActions } from './view'

export class ObjectSelectorActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions')

    public readonly view = new ViewActions(this.sdk)

    public readonly selection = new SelectionActions(this.sdk)

    public readonly details = new DetailsActions(this.sdk)

    public readonly condition = new ConditionActions(this.sdk)



    public confirm(): void {

        const { state, onClose }     = this.sdk
        const { options, selectors } = state

        const items = [...state.chosen.values()]

        if (options.conditions)
            options.onSelect(selectors.getCondition(state))
        else if (options.multiple === false)
            options.onSelect(items[0])
        else
            options.onSelect(items)

        onClose()
    }
}
