import type { z } from 'zod'
import { Holocron, Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { RealtimeSDK } from '@/SDKs/RealtimeSDK/sdk'
import { AsyncEventQueueHandler } from '@/SDKs/RealtimeSDK/EventQueue'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { OntologySDKImpl } from '../sdk'

import API = Ontology.API.ObjectType

/** `OntologySDK.actions.objectType` */
export class ObjectTypeActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.ObjectType')

    public list(request: z.input<typeof API.List.Request>): Promise<API.List.Response> {
        return API.list(api, request)
    }



    public getNeighbors(request: API.GetNeighbors.Request): Promise<API.GetNeighbors.Response> {
        return API.getNeighbors(api, request)
    }



    public readonly meta = {

        getMany: async (rids: Ontology.ObjectType.Rid[]): Promise<API.Meta.GetMany.Response['objectTypes']> => {

            const { objectTypes } = await API.Meta.getMany(api, { rids })

            return objectTypes
        },
    }



    public async get(rid: Ontology.ObjectType.Rid): Promise<Ontology.ObjectType> {
        const { objectType } = await Ontology.API.ObjectType.get(api, rid)

        return objectType
    }



    public async create(request: Ontology.API.ObjectType.Create.Request): Promise<Ontology.ObjectType> {
        try {
            const { objectType } = await Ontology.API.ObjectType.create(api, request)

            await Promise.all([
                this.sdk.invalidate(this.sdk.query.objectTypes),
                LibrarySDK.invalidate(LibrarySDK.query.resource.listChildren(request.parentRid)),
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

            await this.invalidateTypes()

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

            this.sdk.seedQuery(query => query.objectType.get(rid), objectType)

            await this.invalidateTypes()
        }
        catch (error) {
            this.log.error('retryInitialization failed', describeError(error))
            NotificationSDK.toast.error("Couldn't retry initialization", { description: errorMessage(error) })

            throw error
        }
    }



    // The lists of link and action types show their object types too.
    private async invalidateTypes(): Promise<void> {

        const { objectTypes, linkTypes, actionTypes } = this.sdk.query

        await Promise.all([
            this.sdk.invalidate(objectTypes),
            this.sdk.invalidate(linkTypes),
            this.sdk.invalidate(actionTypes),
        ])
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
            this.sdk.seedQuery(query => query.objectType.getIndexation(rid), event.pipeline)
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
            await this.sdk.invalidate(this.sdk.query.objectType.getIndexation(objectType.rid))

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
