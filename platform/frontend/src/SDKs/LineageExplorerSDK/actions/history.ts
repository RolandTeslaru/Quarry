import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { LineageExplorerSDKImpl } from '../sdk'

/**
 * `LineageExplorerSDK.actions.history`: undo and redo, a whole document at a time. The exploration as last saved
 * stays, and the canvas is saved again: going back never makes it match what was saved.
 * Neither write after the move is a step (see the store's `equality`), so the history stays as it is.
 */
export class HistoryActions extends ActionGroup<LineageExplorerSDKImpl> {

    protected readonly log = log.withContext('LineageExplorer.Actions.History')

    public undo(): void {
        const history = this.sdk.history.getState()
        const { exploration, nodes } = this.sdk.document

        // ⌘Z with nothing to undo: the canvas is unchanged, so it stays saved.
        if (history.pastStates.length === 0)
            return

        // What it brings back appears where it was.
        this.sdk.setState({ expandedFrom: null })

        history.undo()

        this.sdk.setDocument(d => {
            d.exploration = exploration
            d.isDirty = true
        })

        this.sdk.actions.view.slideFrom(nodes)
        this.sdk.actions.exploration.scheduleSave()
    }

    public redo(): void {
        const history = this.sdk.history.getState()
        const { exploration, nodes } = this.sdk.document

        if (history.futureStates.length === 0)
            return

        this.sdk.setState({ expandedFrom: null })

        history.redo()

        this.sdk.setDocument(d => {
            d.exploration = exploration
            d.isDirty = true
        })

        this.sdk.actions.view.slideFrom(nodes)
        this.sdk.actions.exploration.scheduleSave()
    }
}
