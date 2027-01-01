import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { describeError, errorMessage } from '@/SDKs/api'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import type { ConstellationSDKImpl } from '../sdk'

type Traversal = 'all' | 'canvas' | 'shortest' | 'shared'

// "Explore around": one hop from the selection, without a search.
export class ExploreActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.Explore')



    // Adds what the selected objects are linked to.
    public async follow(traversal: Traversal): Promise<void> {

        const { selection } = this.sdk.state.document!

        this.sdk.actions.setTraversing(true)

        try {
            const { links, partial } = await this.traverse(traversal)
            const { nodes }          = this.sdk.state.document!

            if (selection.some(id => !nodes[id]))
                return

            if (partial) {
                NotificationSDK.toast.warning('Search limit reached. Try a more specific route.')
                return
            }

            if (!links.length) {
                NotificationSDK.toast.info(traversal === 'shortest' ? 'No path found' : 'No links found')
                return
            }

            this.sdk.actions.document.connect(links)
        }
        catch (error) {
            this.log.error('follow failed', describeError(error))
            NotificationSDK.toast.error("Couldn't follow the links", {
                description: errorMessage(error),
            })
        }
        finally {
            this.sdk.actions.setTraversing(false)
        }
    }



    private traverse(traversal: Traversal): Promise<Ontology.Wayfinder.Traversal> {

        const { wayfinder } = OntologySDK.query

        const document = this.sdk.state.document!
        const starts   = this.sdk.selectors.getSelectedObjects(document)

        switch (traversal) {
            case 'all':
                return OntologySDK.fetch(wayfinder.getNeighbors({ starts }))

            case 'canvas':
                return OntologySDK.fetch(wayfinder.getLinks({
                    starts,
                    within: Object.values(document.nodes).map(node => node.objectRid),
                }))

            case 'shortest':
                return OntologySDK.fetch(wayfinder.getShortestPaths({ starts }))

            case 'shared':
                return OntologySDK.fetch(wayfinder.getSharedNeighbors({ starts }))
        }
    }
}
