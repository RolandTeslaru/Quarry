import { createWithEqualityFn } from 'zustand/traditional'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { BaseSDK } from '@/SDKs/core/BaseSDK'
import type { LinkTypeSelectorOptions } from './options'
import { reducers } from './reducers'
import { getInitialState, type State, type Tab } from './state'

import Filter     = Ontology.Query.Filter
import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType



/** An SDK for one open link type selector. The choice stays in here until it's applied. */
export class LinkTypeSelectorLocalSDK extends BaseSDK<State> {

    public readonly useStore: BaseSDK.Store<State>

    public readonly actions = new Actions(this)

    public override readonly query = OntologySDK.query



    public constructor(options: LinkTypeSelectorOptions) {
        super()

        this.useStore = createWithEqualityFn(
            immer<State>(() => getInitialState(options)),
            shallow,
        )
    }



    public cleanup(): void {}
}



export class Actions extends ActionGroup<LinkTypeSelectorLocalSDK> {

    protected readonly log = log.withContext('LinkTypeSelector.Actions')



    public setTab(tab: Tab): void {
        this.sdk.setState(s => reducers.setTab(s, tab))
    }



    public setSearchText(text: string): void {
        this.sdk.setState(s => reducers.setSearchText(s, text))
    }



    public setDirection(direction: LinkType.Direction): void {
        this.sdk.setState(s => reducers.setDirection(s, direction))
    }



    public setHighlighted(option: string): void {
        this.sdk.setState(s => reducers.setHighlighted(s, option))
    }



    public toggleTarget(rid: ObjectType.Rid): void {
        this.sdk.setState(s => reducers.toggleTarget(s, rid))
    }



    public clearTargets(): void {
        this.sdk.setState(s => reducers.clearTargets(s))
    }



    public toggleLink(linkType: LinkType): void {
        this.sdk.setState(s => reducers.toggleLink(s, linkType))
    }



    public clearLinks(): void {
        this.sdk.setState(s => reducers.clearLinks(s))
    }



    public setBackingFilters(
        linkTypeRids:  LinkType.Rid[],
        objectTypeRid: ObjectType.Rid,
        filters:       Filter.Property[],
    ): void {
        this.sdk.setState(s => reducers.setBackingFilters(s, linkTypeRids, objectTypeRid, filters))
    }



    public apply(): void {

        const { options, targetRids, links } = this.sdk.state

        options.onClose()
        options.onChange({
            toObjectTypeRids: targetRids,
            links:            Object.values(links),
        })
    }
}
