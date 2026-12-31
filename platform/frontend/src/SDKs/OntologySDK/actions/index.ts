import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { OntologySDKImpl } from '../sdk'
import { ActionTypeActions } from './action-type'
import { LinkTypeActions } from './link-type'
import { ObjectActions } from './object'
import { ObjectTypeActions } from './object-type'
import { WayfinderActions } from './wayfinder'

export class OntologyActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions')

    public readonly objectType = new ObjectTypeActions(this.sdk)



    public readonly linkType = new LinkTypeActions(this.sdk)



    public readonly actionType = new ActionTypeActions(this.sdk)



    public readonly object = new ObjectActions(this.sdk)



    public readonly wayfinder = new WayfinderActions(this.sdk)



    public getView(request: Ontology.API.GetView.Request): Promise<Ontology.View> {
        return Ontology.API.getView(api, request)
    }
}
