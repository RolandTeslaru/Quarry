import { LineageExplorer, type Platform } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api, describeError, errorMessage } from '@/SDKs/api'
import { AuditSDK } from '@/SDKs/AuditSDK/sdk'
import { hasSameContent, type LineageExplorerSDKImpl } from '../sdk'

const AUTOSAVE_DELAY_MS = 3_000

/** `LineageExplorerSDK.actions.exploration` */
export class ExplorationActions extends ActionGroup<LineageExplorerSDKImpl> {

    protected readonly log = log.withContext('LineageExplorer.Actions.Exploration')

    private timer?: ReturnType<typeof setTimeout>

    private saving: Promise<void> | null = null

    /** The exploration's page opening — its route's loader. One request: its graph, the open recorded (audit). */
    public async open(
        rid:         LineageExplorer.Exploration.Rid,
        application: Platform.Application.Id,
        abortSignal: AbortSignal,
    ): Promise<LineageExplorer.API.Exploration.Open.Response> {
        await this.flush()

        const response = await LineageExplorer.API.Exploration.open(api, rid, { application })

        const resources = Object.values(response.graph.nodes).map(node => node.libraryResource)
        const view      = await this.sdk.actions.graph.getOntologyView(resources)

        const { document } = this.sdk.state

        // A failed save leaves the local draft available when the exploration reopens.
        if (document?.exploration.rid !== rid || !document.isDirty) {
            // The previous one can still have changed while this one loaded.
            await this.flush()

            // Another one was opened since, and must not be replaced by this one.
            abortSignal.throwIfAborted()

            this.sdk.setState(state => {
                state.document = LineageExplorer.Document.create(response.exploration, response.graph, view)
                state.expandedFrom = null
            })
        }

        // Opening isn't a step: nothing to undo yet.
        this.sdk.history.getState().clear()

        void AuditSDK.invalidate(AuditSDK.query.recents(application))

        return response
    }

    public list(
        request: LineageExplorer.API.Exploration.List.Request,
    ): Promise<LineageExplorer.API.Exploration.List.Response> {
        return LineageExplorer.API.Exploration.list(api, request)
    }

    public async create(request: LineageExplorer.API.Exploration.Create.Request): Promise<LineageExplorer.Exploration> {
        try {
            const { exploration } = await LineageExplorer.API.Exploration.create(api, request)

            void this.sdk.invalidate(this.sdk.query.explorations)

            return exploration
        } catch (error) {
            this.log.error('create failed', describeError(error))
            NotificationSDK.toast.error("Couldn't create the exploration", { description: errorMessage(error) })

            throw error
        }
    }

    public scheduleSave(): void {
        clearTimeout(this.timer)

        this.timer = setTimeout(() => void this.flush(), AUTOSAVE_DELAY_MS)
    }

    /** Saves now what the timer would save later. */
    public async flush(): Promise<void> {
        clearTimeout(this.timer)

        // Each write replaces the whole canvas. Finish the previous one before taking the next snapshot.
        while (this.saving)
            await this.saving

        const { document } = this.sdk.state

        if (!document?.isDirty)
            return

        const saving = this.save(document)

        this.saving = saving

        try {
            await saving
        } finally {
            if (this.saving === saving)
                this.saving = null
        }
    }

    public cleanup(): void {
        clearTimeout(this.timer)

        this.saving = null
    }

    // The document as it was when the save began: by the end, it can have changed or another can be open.
    private async save(document: LineageExplorer.Document): Promise<void> {
        const { rid } = document.exploration

        try {
            const { exploration } = await LineageExplorer.API.Exploration.save(api, rid, {
                nodes:      this.sdk.selectors.exploration.getSavedNodes(document),
                legend:     document.legend,
                appearance: document.appearance,
                branch:     document.branch,
            })

            if (hasSameContent(this.sdk.state, { document })) {
                this.sdk.setDocument(d => {
                    d.reducers.exploration.markSaved(d, exploration)
                })
            }
        } catch (error) {
            const retry = () => {
                const isOpen = this.sdk.state.document?.exploration.rid === rid

                // Once another one has replaced it, this is the only copy of what wasn't saved.
                return isOpen ? this.flush() : this.save(document)
            }

            this.log.error('save failed', describeError(error))
            NotificationSDK.toast.error("Couldn't save the exploration", {
                id:          `save-${rid}`,
                description: errorMessage(error),
                action: {
                    label:   'Retry',
                    onClick: () => void retry(),
                },
            })
        }
    }
}
