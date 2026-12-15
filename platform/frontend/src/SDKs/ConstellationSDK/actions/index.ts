import { Constellation, Graph, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { GraphActions } from './graph'

import API = Constellation.API

export class ConstellationActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions')



    public readonly graph = new GraphActions(this.sdk)



    public list(): Promise<API.List.Response> {
        return API.list(api)
    }



    public get(rid: Constellation.Rid): Promise<API.Get.Response> {
        return API.get(api, rid)
    }



    public async open(rid: Constellation.Rid, application: Platform.Application.Id): Promise<API.Open.Response> {

        const data     = await API.open(api, rid, { application })
        const document = createDocument(data.constellation)

        this.sdk.setState(state => {
            state.documents[rid] = document
        })

        const audit = SDK.get<AuditSDKImpl>('Audit')

        void audit.invalidate(audit.query.recents(application))

        return data
    }



    public async create(request: API.Create.Request): Promise<Constellation> {

        try {
            const { constellation } = await API.create(api, request)

            const library = SDK.get<LibrarySDKImpl>('Library')

            await Promise.all([
                library.invalidate(library.query.children(request.parentRid)),
                this.sdk.invalidate(this.sdk.query.constellations),
            ])

            return constellation
        }
        catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the constellation", {
                description: errorMessage(error),
            })

            throw error
        }
    }



    public async save(rid: Constellation.Rid): Promise<void> {

        const nodes      = this.sdk.state.documents[rid].nodes
        const placements = this.sdk.selectors.getPlacements(nodes)

        try {
            await API.save(api, rid, { nodes: placements })

            // Edits made while the save was in flight still need saving.
            if (this.sdk.state.documents[rid].nodes === nodes) {
                this.sdk.setState(state => {
                    state.documents[rid].isDirty = false
                })
            }

            void this.sdk.invalidate(this.sdk.query.constellation(rid))
        }
        catch (error) {
            this.log.error('save failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the constellation", {
                description: errorMessage(error),
            })

            throw error
        }
    }
}



function createDocument(resource: Constellation): ConstellationSDK.Document {

    const { nodes: placements, ...constellation } = resource

    const nodes: ConstellationSDK.Document['nodes'] = {}

    for (const placement of placements) {
        const rid = Constellation.Node.createRid()

        nodes[rid] = {
            rid,
            ...placement,
        }
    }

    return {
        constellation,
        nodes,
        edges:     {},
        isDirty:   false,
        reducers:  Graph.Document.reducers,
        selectors: Graph.Document.selectors,
    }
}
