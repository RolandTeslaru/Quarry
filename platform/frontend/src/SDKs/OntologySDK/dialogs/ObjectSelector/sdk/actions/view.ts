import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ObjectSelectorLocalSDK } from '..'
import { INITIAL_VIEW, type Tab } from '../state'

import Filter      = Ontology.Query.Filter
import Quicksearch = Ontology.Query.Quicksearch

// The open tab: its text and filters.
export class ViewActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions.View')



    public setTab(tab: Tab): void {
        this.sdk.setState(state => {
            state.currentTab     = tab
            state.views.selected = INITIAL_VIEW
            state.inspected      = null
        })
    }



    public setText(text: string): void {

        const { state } = this.sdk

        if (state.selectors.canChoose(state))
            return this.change({ text })

        this.sdk.setState(state => {
            state.condition.value = text
            state.inspected       = null
        })
    }



    public setFilters(filters: Filter[]): void {
        this.change({ filters })
    }



    private change(fields: Partial<Quicksearch.Request>) {

        const { currentTab } = this.sdk.state

        // "Select all" was loading what the tab matched before.
        if (currentTab === 'all')
            this.sdk.actions.selection.stop()

        this.sdk.setState(state => {
            Object.assign(state.views[currentTab], fields)
            state.inspected = null
        })
    }
}
