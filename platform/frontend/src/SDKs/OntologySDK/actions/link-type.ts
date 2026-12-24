import { Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { OntologySDKImpl } from '../sdk'

// Each link type is up to four rows of a picker, so a page fills its list and starts scrolling.
const SEARCH_PAGE_SIZE = 10

/** `OntologySDK.actions.linkType` */
export class LinkTypeActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.LinkType')

    public async list(): Promise<Ontology.LinkType[]> {
        const { linkTypes } = await Ontology.API.LinkType.list(api)

        return linkTypes
    }

    /** A page of link types matching `query`, by name, that use one of these object types: a picker's list. */
    public search(
        query:          string,
        objectTypeRids: Ontology.ObjectType.Rid[],
        offset:         number,
    ): Promise<Ontology.API.LinkType.Search.Response> {
        return Ontology.API.LinkType.search(api, {
            query,
            objectTypeRids,
            offset,
            limit: SEARCH_PAGE_SIZE,
        })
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
