import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { OntologySDK, OntologySDKImpl } from '../sdk'

import API = Ontology.API.ActionType

/** `OntologySDK.actions.actionType` */
export class ActionTypeActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.ActionType')

    /** A page of action types: those that match its search and filters. */
    public list(request: z.input<typeof API.List.Request>): Promise<API.List.Response> {
        return API.list(api, request)
    }

    /** The same page, with the object types they write as meta: Ontology Studio's table. */
    public async listWithObjectTypes(request: z.input<typeof API.List.Request>): Promise<OntologySDK.ActionTypePage> {
        const page = await this.list(request)

        const rids = new Set<Ontology.ObjectType.Rid>()

        for (const actionType of page.actionTypes)
            for (const rid of Ontology.ActionType.getObjectTypeRids(actionType))
                rids.add(rid)

        return {
            ...page,
            objectTypes: await this.sdk.actions.objectType.getMetas([...rids]),
        }
    }

    public async create(request: Ontology.API.ActionType.Create.Request): Promise<Ontology.ActionType> {
        try {
            const { actionType } = await Ontology.API.ActionType.create(api, request)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.actionTypes),
                LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.parentRid)),
            ])

            return actionType
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create action type", { description: errorMessage(error) })

            throw error
        }
    }

    /** Executes it with its form’s values: the edits it made. The caller shows why one failed. */
    public async execute(rid: Ontology.ActionType.Rid, request: Ontology.API.Kinetic.ExecuteAction.Request): Promise<Ontology.Edit[]> {
        const { edits } = await Ontology.API.Kinetic.executeAction(api, rid, request)

        return edits
    }

    /** Into the Library's trash, which reports how it went; then out of every list of action types. */
    public async trash(actionType: Ontology.ActionType): Promise<void> {
        await LibrarySDK.actions.resource.trash(actionType)

        await this.sdk.invalidate({ queryKey: this.sdk.query.actionTypes.queryKey })
    }
}
