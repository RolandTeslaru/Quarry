import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { OntologySDKImpl } from '../sdk'
import { ActionTypeActions } from './action-type'
import { LinkTypeActions } from './link-type'
import { ObjectTypeActions } from './object-type'
import { QueryActions } from './query'
import { WayfinderActions } from './wayfinder'

export class OntologyActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions')

    public readonly objectType = new ObjectTypeActions(this.sdk)



    public readonly linkType = new LinkTypeActions(this.sdk)



    public readonly actionType = new ActionTypeActions(this.sdk)



    public readonly query = new QueryActions(this.sdk)



    public readonly wayfinder = new WayfinderActions(this.sdk)
}
