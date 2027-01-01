import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ObjectSelectorLocalSDK } from '..'
import { reducers } from '../reducers'
import type { Tab } from '../state'

// The open tab, and what's searched for in it. Its filters have an SDK of their own.
export class ViewActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions.View')



    public setTab(tab: Tab): void {
        this.sdk.setState(s => reducers.setTab(s, tab))
    }



    public setText(text: string): void {
        this.sdk.setState(s => reducers.setText(s, text))
    }
}
