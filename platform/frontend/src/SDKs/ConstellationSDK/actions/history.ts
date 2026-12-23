import type { Constellation } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ConstellationSDKImpl } from '../sdk'

export class HistoryActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.History')



    public undo(rid: Constellation.Rid): void {

        const history = this.sdk.history.getState()

        if (history.pastStates.length)
            this.move(rid, () => history.undo())
    }



    public redo(rid: Constellation.Rid): void {

        const history = this.sdk.history.getState()

        if (history.futureStates.length)
            this.move(rid, () => history.redo())
    }



    // A step holds every document whole. Only this one's canvas goes back: its searches and details stay as they are.
    private move(rid: Constellation.Rid, step: () => void): void {

        const { documents } = this.sdk.state

        step()

        const { nodes, edges, edgeType, selection } = this.sdk.state.documents[rid]

        this.sdk.setState({
            documents: {
                ...documents,
                [rid]: {
                    ...documents[rid],
                    nodes,
                    edges,
                    edgeType,
                    selection,
                    expansion: undefined,
                    isDirty:   true,
                },
            },
        })

        this.sdk.actions.scheduleSave(rid)
    }
}
