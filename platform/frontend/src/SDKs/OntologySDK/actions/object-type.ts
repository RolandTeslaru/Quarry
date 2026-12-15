import { Holocron, Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { RealtimeSDK } from '@/SDKs/RealtimeSDK/sdk'
import { AsyncEventQueueHandler } from '@/SDKs/RealtimeSDK/EventQueue'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { OntologySDKImpl } from '../sdk'

import Meta = Ontology.API.ObjectType.Meta

// A picker's page: enough to fill its list and start scrolling.
const META_PAGE_SIZE = 50

/** `OntologySDK.actions.objectType` */
export class ObjectTypeActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.ObjectType')

    /** A page of object types as meta, by name, matching `query`: a picker's list. */
    public listMeta(query: string, offset: number): Promise<Meta.List.Response> {
        return Meta.list(api, {
            query,
            offset,
            limit: META_PAGE_SIZE,
        })
    }



    /** These object types as meta, by RID: what a list of links or actions names. */
    public async getMetas(rids: Ontology.ObjectType.Rid[]): Promise<Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Meta>> {
        const { objectTypes } = await Meta.getMany(api, { rids })

        return objectTypes
    }



    public async get(rid: Ontology.ObjectType.Rid): Promise<Ontology.ObjectType> {
        const { objectType } = await Ontology.API.ObjectType.get(api, rid)

        return objectType
    }



    /** Its link types, from either side. */
    public async getLinkTypes(rid: Ontology.ObjectType.Rid): Promise<Ontology.LinkType[]> {
        const { linkTypes } = await Ontology.API.ObjectType.listLinkTypes(api, rid)

        return linkTypes
    }



    /** Its action types: the ways to change its objects. */
    public async getActionTypes(rid: Ontology.ObjectType.Rid): Promise<Ontology.ActionType[]> {
        const { actionTypes } = await Ontology.API.ObjectType.listActionTypes(api, rid)

        return actionTypes
    }



    public async create(request: Ontology.API.ObjectType.Create.Request): Promise<Ontology.ObjectType> {
        try {
            const { objectType } = await Ontology.API.ObjectType.create(api, request)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.objectTypes),
                LibrarySDK.invalidate(LibrarySDK.query.children(request.parentRid)),
            ])

            return objectType
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create object type", { description: errorMessage(error) })

            throw error
        }
    }



    /** Its whole definition, as edited: its index is rebuilt to match. */
    public async replace(rid: Ontology.ObjectType.Rid, request: Ontology.API.ObjectType.Replace.Request): Promise<Ontology.ObjectType> {
        try {
            const { objectType } = await Ontology.API.ObjectType.replace(api, rid, request)

            await this.sdk.invalidate(this.sdk.query.objectTypes)

            return objectType
        }
        catch (error) {
            this.log.error('replace failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save object type", { description: errorMessage(error) })

            throw error
        }
    }



    public async retryInitialization(rid: Ontology.ObjectType.Rid): Promise<void> {

        try {
            const { objectType } = await Ontology.API.ObjectType.retryInitialization(api, rid)

            this.sdk.seedQuery(query => query.objectType(rid), objectType)

            await this.sdk.invalidate(this.sdk.query.objectTypes)
        }
        catch (error) {
            this.log.error('retryInitialization failed', describeError(error))
            NotificationSDK.toast.error("Couldn't retry initialization", { description: errorMessage(error) })

            throw error
        }
    }



    /** Its indexation pipeline as it is now: null before it has one. */
    public async getIndexation(rid: Ontology.ObjectType.Rid): Promise<Holocron.Pipeline | null> {
        const { pipeline } = await Holocron.API.Indexation.get(api, rid)

        return pipeline
    }



    /**
     * Keeps its indexation live — a run started, went live, failed or was canceled — until the returned function is
     * called: each status Holocron announces replaces the one in the query.
     */
    public followIndexation(rid: Ontology.ObjectType.Rid): () => void {
        // Events apply in arrival order, through the same queue an async handler would need.
        const events = new AsyncEventQueueHandler<Holocron.Event.Pipeline.Updated>(event => {
            this.sdk.seedQuery(query => query.indexation(rid), event.pipeline)
        })

        const unsubscribe = RealtimeSDK.subscribeToChannel(
            Holocron.Event.getChannel(rid),
            Holocron.Event.Pipeline.Updated.Schema,
            event => events.add(event),
        )

        return () => {
            unsubscribe()
            events.clear()
        }
    }



    /** Its queued edits written, then its pipeline's build started in Forge: resolves once Forge has the build. */
    public async startIndexation(objectType: Ontology.ObjectType): Promise<void> {
        try {
            await Holocron.API.Indexation.start(api, objectType.rid)
            await this.sdk.invalidate(this.sdk.query.indexation(objectType.rid))

            NotificationSDK.toast.success(`Indexing ${objectType.name}`, { description: 'Forge is building its pipeline.' })
        }
        catch (error) {
            this.log.error('startIndexation failed', describeError(error))
            NotificationSDK.toast.error(`Couldn't index ${objectType.name}`, { description: errorMessage(error) })

            throw error
        }
    }



    /** Into the Library's trash, which reports how it went; then out of every list, theirs and those naming it. */
    public async trash(objectType: Ontology.ObjectType.Meta): Promise<void> {
        await LibrarySDK.actions.resource.trash(objectType)

        await this.sdk.invalidate({ queryKey: ['ontology'] })
    }
}
