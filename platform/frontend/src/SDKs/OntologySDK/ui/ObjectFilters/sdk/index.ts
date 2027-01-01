import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { BaseSDK } from '@/SDKs/core/BaseSDK'
import { reducers } from './reducers'
import type { State } from './state'

import ObjectType = Ontology.ObjectType
import Filter     = Ontology.Query.Filter



/**
 * An SDK for one list of filters: the rules for changing them, and what's worked out from them. It keeps nothing. The
 * filters stay in the owner's store, which is given as a part of it.
 *
 *   filters = new ObjectFiltersLocalSDK(scopeStore(this.useStore, { read: s => s.filters }))
 */
export class ObjectFiltersLocalSDK extends BaseSDK<State> {

    public readonly actions = new Actions(this)

    public override readonly query = OntologySDK.query



    public constructor(public readonly useStore: BaseSDK.Store<State>) {
        super()
    }



    public cleanup(): void {}
}



export class Actions extends ActionGroup<ObjectFiltersLocalSDK> {

    protected readonly log = log.withContext('ObjectFilters.Actions')



    public set(position: number, filter: Filter): void {
        this.sdk.setState(s => reducers.set(s, position, filter))
    }



    public remove(position: number): void {
        this.sdk.setState(s => reducers.remove(s, position))
    }



    public setObjectTypes(rids: ObjectType.Rid[]): void {
        this.sdk.setState(s => reducers.setObjectTypes(s, rids))
    }



    public toggleObjectType(rid: ObjectType.Rid): void {
        this.sdk.setState(s => reducers.toggleObjectType(s, rid))
    }



    public clear(): void {
        this.sdk.setState(s => reducers.clear(s))
    }
}
