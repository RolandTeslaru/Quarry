import { Constellation, type Graph, type Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ConstellationSDKImpl } from '../sdk'

export class GraphActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.Graph')



    public add(rid: Constellation.Rid, object: Ontology.Object.Reference): void {

        this.sdk.setState(state => {
            const document = state.documents[rid]
            const position = document.selectors.layout.getPositionBelow(document, {})

            document.reducers.node.add(document, {
                rid: Constellation.Node.createRid(),
                object,
                position,
            })
        })
    }



    public remove(rid: Constellation.Rid, nodeRids: Iterable<Graph.Node.Rid>): void {

        this.sdk.setState(state => {
            const document = state.documents[rid]

            for (const nodeRid of nodeRids)
                document.reducers.node.remove(document, nodeRid)
        })
    }



    public setPositions(
        rid:       Constellation.Rid,
        positions: Record<Graph.Node.Rid, Graph.Node['position']>,
    ): void {

        this.sdk.setState(state => {
            const document = state.documents[rid]

            document.reducers.layout.node.setPositions(document, positions)
        })
    }
}
