import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ConstellationSDKImpl } from '../sdk'

export class HistoryActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.History')



    public undo(): void {

        const history = this.sdk.history.getState()

        if (history.pastStates.length)
            this.move(() => history.undo())
    }



    public redo(): void {

        const history = this.sdk.history.getState()

        if (history.futureStates.length)
            this.move(() => history.redo())
    }



    // A step holds the constellation whole. Only its canvas goes back: its searches and details stay as they are.
    private move(step: () => void): void {

        const { meta, searches, nodes } = this.sdk.state.document!

        step()

        this.sdk.setState(state => {
            const document = state.document!

            document.meta      = meta
            document.searches  = searches
            document.expansion = undefined
            document.isDirty   = true
        })

        this.sdk.actions.canvas.slideFrom(nodes)
        this.sdk.actions.scheduleSave()
    }
}
