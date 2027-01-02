import { Constellation, Graph, type Platform } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { api, describeError, errorMessage } from '@/SDKs/api'
import type { AuditSDKImpl } from '@/SDKs/AuditSDK/sdk'
import type { LibrarySDKImpl } from '@/SDKs/LibrarySDK/sdk'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getEdges, getNodes } from '../selectors'
import { getInitialState } from '../state'
import { CanvasActions } from './canvas'
import { DocumentActions } from './document'
import { ExploreActions } from './explore'
import { HistoryActions } from './history'
import { WayfinderActions } from './wayfinder'

import API = Constellation.API

const AUTOSAVE_DELAY_MS = 3_000

export class ConstellationActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions')



    public readonly document = new DocumentActions(this.sdk)



    public readonly explore = new ExploreActions(this.sdk)



    public readonly history = new HistoryActions(this.sdk)



    public readonly canvas = new CanvasActions(this.sdk)



    public readonly wayfinder = new WayfinderActions(this.sdk)



    private timer?: ReturnType<typeof setTimeout>



    private saving: Promise<void> | null = null



    public list(request: API.List.Request): Promise<API.List.Response> {
        return API.list(api, request)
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

        const { document } = this.sdk.state

        // A failed save leaves the local draft available when the graph reopens.
        if (document?.meta.rid !== rid || !document.isDirty) {
            // The previous one can still have changed while this one loaded.
            await this.flush()

            // Another one was opened since, and must not be replaced by this one.
            abortSignal.throwIfAborted()

            this.sdk.setState({ document: createOpenConstellation(data.constellation) })
        }

        this.sdk.setState(getInitialState(this.sdk.state.document))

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
                library.invalidate(library.query.resource.listChildren(request.parentRid)),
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



    public toggleRightSidebar(): void {
        this.sdk.setState(state => {
            state.rightSidebarOpen = !state.rightSidebarOpen
        })
    }



    public setDetails(details: ConstellationSDK.State['details']): void {
        this.sdk.setState(state => {
            state.details = details
        })
    }



    public setTraversing(traversing: boolean): void {
        this.sdk.setState(state => {
            state.traversing = traversing
        })
    }



    public edit(change: (document: ConstellationSDK.OpenConstellation) => void): void {

        const previous = this.sdk.state.document!

        this.sdk.setState(state => {
            change(state.document!)
        })

        if (sameContent(previous, this.sdk.state.document!))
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

        const { document } = this.sdk.state

        if (!document?.isDirty)
            return

        const saving = this.save(document)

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
    private async save(document: ConstellationSDK.OpenConstellation): Promise<void> {

        const { meta, nodes, edges, searches, appearance } = document

        const placements = this.sdk.selectors.getPlacements(nodes)
        const links      = this.sdk.selectors.getLinks(edges)

        try {
            await API.save(api, meta.rid, {
                nodes: placements,
                links,
                searches,
                appearance,
            })

            const current = this.sdk.state.document

            if (current && sameContent(current, document)) {
                this.sdk.setState(state => {
                    state.document!.isDirty = false
                })
            }

            void this.sdk.invalidate(this.sdk.query.get(meta.rid))
        }
        catch (error) {
            const retry = () => {
                const isOpen = this.sdk.state.document?.meta.rid === meta.rid

                // Once another one has replaced it, this is the only copy of what wasn't saved.
                return isOpen ? this.flush() : this.save(document)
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
        && a.appearance === b.appearance
}



function createOpenConstellation(constellation: Constellation): ConstellationSDK.OpenConstellation {

    const { nodes: placements, links, searches, appearance, ...meta } = constellation

    const nodes = getNodes(placements)

    return {
        meta,
        nodes,
        searches,
        appearance,
        selection: [],
        edges:     getEdges(nodes, links),
        isDirty:   false,
        reducers:  Graph.Document.reducers,
        selectors: Graph.Document.selectors,
    }
}
