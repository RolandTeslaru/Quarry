import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { OntologySDK, OntologySDKImpl } from '../sdk'

import API = Ontology.API.LinkType

// The most the server gives at once.
const MAX_PAGE_SIZE = 100

/** `OntologySDK.actions.linkType` */
export class LinkTypeActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.LinkType')

    /** A page of link types: those that match its search and filters. */
    public list(request: z.input<typeof API.List.Request>): Promise<API.List.Response> {
        return API.list(api, request)
    }

    /** The same page, with the object types they join as meta: Ontology Studio's table. */
    public async listWithObjectTypes(request: z.input<typeof API.List.Request>): Promise<OntologySDK.LinkTypePage> {
        const page = await this.list(request)

        const rids = new Set<Ontology.ObjectType.Rid>()

        for (const { sides } of page.linkTypes) {
            rids.add(sides.from.objectTypeRid)
            rids.add(sides.to.objectTypeRid)
        }

        return {
            ...page,
            objectTypes: await this.sdk.actions.objectType.getMetas([...rids]),
        }
    }

    /** Every link type that uses this object type, on either side or as the intermediary. */
    public async getAllUsing(objectTypeRid: Ontology.ObjectType.Rid): Promise<Ontology.LinkType[]> {
        const linkTypes: Ontology.LinkType[] = []

        let offset: number | null = 0

        while (offset !== null) {
            const page: API.List.Response = await this.list({
                objectTypeRids: [objectTypeRid],
                limit:          MAX_PAGE_SIZE,
                offset,
            })

            linkTypes.push(...page.linkTypes)
            offset = page.nextOffset
        }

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
                LibrarySDK.invalidate(LibrarySDK.query.children(request.parentRid)),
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

        await this.sdk.invalidate({ queryKey: ['ontology', 'linkTypes'] })
    }
}
