import { Constellation, Graph, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getEdges } from '../selectors'
import { GraphActions } from './graph'
import { HistoryActions } from './history'

import API = Constellation.API

const AUTOSAVE_DELAY_MS = 3_000

export class ConstellationActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions')



    public readonly graph = new GraphActions(this.sdk)



    public readonly history = new HistoryActions(this.sdk)



    private readonly timers = new Map<Constellation.Rid, ReturnType<typeof setTimeout>>()



    private readonly saves = new Map<Constellation.Rid, Promise<void>>()



    public list(): Promise<API.List.Response> {
        return API.list(api)
    }



    public get(rid: Constellation.Rid): Promise<API.Get.Response> {
        return API.get(api, rid)
    }



    public async open(rid: Constellation.Rid, application: Platform.Application.Id): Promise<API.Open.Response> {

        await this.flush(rid)

        const data = await API.open(api, rid, { application })

        // A failed save leaves the local draft available when the graph reopens.
        if (!this.sdk.state.documents[rid]?.isDirty) {
            const document = createDocument(data.constellation)

            this.sdk.setState(state => {
                state.documents[rid] = document
            })
        }

        // Opening isn't a step: nothing to undo yet.
        this.sdk.history.getState().clear()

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



    public edit(rid: Constellation.Rid, change: (document: ConstellationSDK.Document) => void): void {

        const previous = this.sdk.state.documents[rid]

        this.sdk.setState(state => {
            change(state.documents[rid])
        })

        if (sameContent(previous, this.sdk.state.documents[rid]))
            return

        this.scheduleSave(rid)
    }



    public scheduleSave(rid: Constellation.Rid): void {

        clearTimeout(this.timers.get(rid))

        const timer = setTimeout(() => void this.flush(rid), AUTOSAVE_DELAY_MS)

        this.timers.set(rid, timer)
    }



    public async flush(rid: Constellation.Rid): Promise<void> {

        clearTimeout(this.timers.get(rid))
        this.timers.delete(rid)

        // Each write replaces the whole graph. Finish the previous one before taking the next snapshot.
        while (this.saves.has(rid))
            await this.saves.get(rid)

        const document = this.sdk.state.documents[rid]

        if (!document?.isDirty)
            return

        const saving = this.save(rid, document)

        this.saves.set(rid, saving)

        try {
            await saving
        }
        finally {
            if (this.saves.get(rid) === saving)
                this.saves.delete(rid)
        }
    }



    public cleanup(): void {

        for (const timer of this.timers.values())
            clearTimeout(timer)

        this.timers.clear()
        this.saves.clear()
    }



    private async save(rid: Constellation.Rid, document: ConstellationSDK.Document): Promise<void> {

        const { nodes, edges, searches, edgeType } = document

        const placements = this.sdk.selectors.getPlacements(nodes)
        const links      = this.sdk.selectors.getLinks(edges)

        try {
            await API.save(api, rid, {
                nodes: placements,
                links,
                searches,
                edgeType,
            })

            const current = this.sdk.state.documents[rid]

            if (current && sameContent(current, document)) {
                this.sdk.setState(state => {
                    state.documents[rid].isDirty = false
                })
            }

            void this.sdk.invalidate(this.sdk.query.constellation(rid))
        }
        catch (error) {
            this.log.error('save failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the constellation", {
                id:          `save-${rid}`,
                description: errorMessage(error),
                action: {
                    label:   'Retry',
                    onClick: () => void this.flush(rid),
                },
            })
        }
    }
}



function sameContent(a: ConstellationSDK.Document, b: ConstellationSDK.Document): boolean {
    return a.nodes === b.nodes
        && a.edges === b.edges
        && a.searches === b.searches
        && a.edgeType === b.edgeType
}



function createDocument(resource: Constellation): ConstellationSDK.Document {

    const { nodes: placements, links, searches, edgeType, ...constellation } = resource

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
        searches,
        edgeType,
        selection: [],
        edges:     getEdges(nodes, links),
        isDirty:   false,
        reducers:  Graph.Document.reducers,
        selectors: Graph.Document.selectors,
    }
}
