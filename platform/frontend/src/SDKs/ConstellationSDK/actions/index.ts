import { Constellation, Graph, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import { getEveryPage } from '@/SDKs/core/pages'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getEdges, getNodes } from '../selectors'
import { createView } from '../view'
import { GraphActions } from './graph'
import { HistoryActions } from './history'
import { ViewActions } from './view'
import { WayfinderActions } from './wayfinder'

import API = Constellation.API

const AUTOSAVE_DELAY_MS = 3_000

// The most the server gives at once.
const MAX_PAGE_SIZE = 100

export class ConstellationActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions')



    public readonly graph = new GraphActions(this.sdk)



    public readonly history = new HistoryActions(this.sdk)



    public readonly view = new ViewActions(this.sdk)



    public readonly wayfinder = new WayfinderActions(this.sdk)



    private timer?: ReturnType<typeof setTimeout>



    private saving: Promise<void> | null = null



    public list(request: API.List.Request): Promise<API.List.Response> {
        return API.list(api, request)
    }



    public async getAll(): Promise<Constellation.Meta[]> {

        const pages = await getEveryPage(offset => API.list(api, { limit: MAX_PAGE_SIZE, offset }))

        return pages.flatMap(page => page.constellations)
    }



    public get(rid: Constellation.Rid): Promise<API.Get.Response> {
        return API.get(api, rid)
    }



    public async open(
        rid:         Constellation.Rid,
        application: Platform.Application.Id,
        abortSignal: AbortSignal,
    ): Promise<API.Open.Response> {

        await this.flush()

        const data = await API.open(api, rid, { application })

        const { constellation } = this.sdk.state

        // A failed save leaves the local draft available when the graph reopens.
        if (constellation?.meta.rid !== rid || !constellation.isDirty) {
            // The previous one can still have changed while this one loaded.
            await this.flush()

            // Another one was opened since, and must not be replaced by this one.
            abortSignal.throwIfAborted()

            this.sdk.setState({ constellation: createOpenConstellation(data.constellation) })
        }

        this.sdk.setState({ view: createView() })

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



    public edit(change: (constellation: ConstellationSDK.OpenConstellation) => void): void {

        const previous = this.sdk.state.constellation!

        this.sdk.setState(state => {
            change(state.constellation!)
        })

        if (sameContent(previous, this.sdk.state.constellation!))
            return

        this.scheduleSave()
    }



    public scheduleSave(): void {

        clearTimeout(this.timer)

        this.timer = setTimeout(() => void this.flush(), AUTOSAVE_DELAY_MS)
    }



    public async flush(): Promise<void> {

        clearTimeout(this.timer)

        // Each write replaces the whole graph. Finish the previous one before taking the next snapshot.
        while (this.saving)
            await this.saving

        const { constellation } = this.sdk.state

        if (!constellation?.isDirty)
            return

        const saving = this.save(constellation)

        this.saving = saving

        try {
            await saving
        }
        finally {
            if (this.saving === saving)
                this.saving = null
        }
    }



    public cleanup(): void {

        clearTimeout(this.timer)

        this.saving = null
    }



    // The constellation as it was when the save began: by the end, it can have changed or another can be open.
    private async save(constellation: ConstellationSDK.OpenConstellation): Promise<void> {

        const { meta, nodes, edges, searches, edgeType } = constellation

        const placements = this.sdk.selectors.getPlacements(nodes)
        const links      = this.sdk.selectors.getLinks(edges)

        try {
            await API.save(api, meta.rid, {
                nodes: placements,
                links,
                searches,
                edgeType,
            })

            const current = this.sdk.state.constellation

            if (current && sameContent(current, constellation)) {
                this.sdk.setState(state => {
                    state.constellation!.isDirty = false
                })
            }

            void this.sdk.invalidate(this.sdk.query.constellation(meta.rid))
        }
        catch (error) {
            const retry = () => {
                const isOpen = this.sdk.state.constellation?.meta.rid === meta.rid

                // Once another one has replaced it, this is the only copy of what wasn't saved.
                return isOpen ? this.flush() : this.save(constellation)
            }

            this.log.error('save failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the constellation", {
                id:          `save-${meta.rid}`,
                description: errorMessage(error),
                action: {
                    label:   'Retry',
                    onClick: () => void retry(),
                },
            })
        }
    }
}



function sameContent(a: ConstellationSDK.OpenConstellation, b: ConstellationSDK.OpenConstellation): boolean {
    return a.nodes === b.nodes
        && a.edges === b.edges
        && a.searches === b.searches
        && a.edgeType === b.edgeType
}



function createOpenConstellation(constellation: Constellation): ConstellationSDK.OpenConstellation {

    const { nodes: placements, links, searches, edgeType, ...meta } = constellation

    const nodes = getNodes(placements)

    return {
        meta,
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
