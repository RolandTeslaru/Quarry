import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { OntologySDKImpl } from '../sdk'

import API = Ontology.API.LinkType

/** `OntologySDK.actions.linkType` */
export class LinkTypeActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.LinkType')



    public list(request: z.input<typeof API.List.Request>): Promise<API.List.Response> {
        return API.list(api, request)
    }



    public async getMany(rids: Ontology.LinkType.Rid[]): Promise<API.GetMany.Response['linkTypes']> {

        const { linkTypes } = await API.getMany(api, { rids })

        return linkTypes
    }



    public async get(rid: Ontology.LinkType.Rid): Promise<Ontology.LinkType> {
        const { linkType } = await Ontology.API.LinkType.get(api, rid)

        return linkType
    }

    public async create(request: Ontology.API.LinkType.Create.Request): Promise<Ontology.LinkType> {
        try {
            const { linkType } = await Ontology.API.LinkType.create(api, request)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.linkTypes),
                LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.parentRid)),
            ])

            return linkType
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create link type", { description: errorMessage(error) })

            throw error
        }
    }

    /** Into the Library's trash, which reports how it went; then out of every list of link types. */
    public async trash(linkType: Ontology.LinkType): Promise<void> {
        await LibrarySDK.actions.resource.trash(linkType)

        await this.sdk.invalidate(this.sdk.query.linkTypes)
    }
}
