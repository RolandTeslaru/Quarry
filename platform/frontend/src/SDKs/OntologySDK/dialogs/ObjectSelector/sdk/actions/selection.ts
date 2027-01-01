import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { errorMessage } from '@/SDKs/api'
import type { ObjectSelectorLocalSDK } from '..'
import { reducers } from '../reducers'
import { INITIAL_ALL_SELECTION_REQUEST, SELECT_ALL_LIMIT } from '../state'

import OObject     = Ontology.Object
import Quicksearch = Ontology.Query.Quicksearch

// As many as the API gives at a time.
const PAGE_LIMIT = 100

// The ticked objects.
export class SelectionActions extends ActionGroup<ObjectSelectorLocalSDK> {

    protected readonly log = log.withContext('ObjectSelector.Actions.Selection')

    // Goes up when "Select all" starts or stops, so an older one still loading knows to give up.
    private run = 0



    public choose(items: OObject.Meta[], checked: boolean): void {
        this.sdk.setState(state => reducers.choose(state, items, checked))
    }



    public clear(): void {
        this.sdk.setState(state => reducers.clearChosen(state))
    }



    // Counts what the All tab matches, then ticks it. Over the limit, it's left to `selectFirst` or `stop`.
    public async selectAll(): Promise<void> {

        const { state } = this.sdk

        const { text, filters } = state.selectors.searchRequest(state)

        const run = ++this.run

        this.sdk.setState(state => reducers.updateAllSelectionRequest(state, {
            ...INITIAL_ALL_SELECTION_REQUEST,
            pending: true,
        }))

        try {
            const { total } = await OntologySDK.actions.object.getFilterCounts({
                text,
                filters,
            })

            if (run !== this.run)
                return

            this.sdk.setState(state => reducers.updateAllSelectionRequest(state, { total }))

            if (total <= SELECT_ALL_LIMIT)
                await this.selectFirst()
        }
        catch (error) {
            if (run !== this.run)
                return

            this.sdk.setState(state => reducers.updateAllSelectionRequest(state, { error: errorMessage(error) }))
        }
    }



    // Ticks as many of the counted objects as the limit allows, in the order they're listed.
    public async selectFirst(): Promise<void> {

        const { run }   = this
        const { state } = this.sdk

        const request = state.selectors.searchRequest(state)
        const count   = Math.min(state.pendingAllSelectionRequest.total ?? 0, SELECT_ALL_LIMIT)

        const requests: Promise<Quicksearch.Response>[] = []

        for (let offset = 0; offset < count; offset += PAGE_LIMIT)
            requests.push(OntologySDK.actions.object.quickSearch({
                ...request,
                page: {
                    limit: PAGE_LIMIT,
                    offset,
                },
            }))

        const pages = await Promise.all(requests)

        if (run !== this.run)
            return

        const items = pages.flatMap(page => page.items)

        this.run++

        this.sdk.setState(state => {
            reducers.choose(state, items, true)
            reducers.updateAllSelectionRequest(state, { pending: false })
        })
    }



    // What's been counted stays, for the popover to show while it fades.
    public stop(): void {
        this.run++

        this.sdk.setState(state => reducers.updateAllSelectionRequest(state, { pending: false }))
    }
}
