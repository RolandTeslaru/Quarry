import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { describeError, errorMessage } from '@/SDKs/api'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import type { ConstellationSDKImpl } from '../sdk'

import OObject   = Ontology.Object
import Wayfinder = Ontology.Wayfinder

type Traversal = 'all' | 'canvas' | 'shortest' | 'shared'

export class WayfinderActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.Wayfinder')



    public open(search: Wayfinder.Search = Wayfinder.createSearch()): void {
        this.sdk.setState(({ view }) => {
            view.search = {
                id: view.search.id + 1,
                search,
            }
            view.sidebar = true
        })
    }



    // The selected objects become the start of a new search.
    public async openFromSelection(): Promise<void> {

        const constellation = this.sdk.state.constellation!

        const starts        = this.sdk.selectors.getSelectedObjects(constellation)
        const objectTypeRid = OObject.getTypeRid(starts[0])

        this.setTraversing(true)

        try {
            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType(objectTypeRid))

            if (this.sdk.state.constellation!.meta.rid !== constellation.meta.rid)
                return

            const keys   = starts.map(start => OObject.getPrimaryKey(start))
            const filter = Wayfinder.createKeyFilter(objectType, objectType.primaryKey, keys)

            this.sdk.actions.view.setDetails(null)

            this.open(Wayfinder.createSearch({
                types:   [objectTypeRid],
                filters: [{
                    ...filter,
                    on: 'object',
                }],
            }))
        }
        catch (error) {
            this.log.error('search from the selection failed', describeError(error))
            NotificationSDK.toast.error("Couldn't start the search", {
                description: errorMessage(error),
            })
        }
        finally {
            this.setTraversing(false)
        }
    }



    // Adds what the selected objects are linked to.
    public async follow(traversal: Traversal): Promise<void> {

        const { selection } = this.sdk.state.constellation!

        this.setTraversing(true)

        try {
            const { links, partial } = await this.traverse(traversal)
            const { nodes }          = this.sdk.state.constellation!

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

            this.sdk.actions.graph.connect(links)
        }
        catch (error) {
            this.log.error('follow failed', describeError(error))
            NotificationSDK.toast.error("Couldn't follow the links", {
                description: errorMessage(error),
            })
        }
        finally {
            this.setTraversing(false)
        }
    }



    private traverse(traversal: Traversal): Promise<Wayfinder.Traversal> {

        const { wayfinder } = OntologySDK.query

        const constellation = this.sdk.state.constellation!
        const starts        = this.sdk.selectors.getSelectedObjects(constellation)

        switch (traversal) {
            case 'all':
                return OntologySDK.fetch(wayfinder.neighbors({ starts }))

            case 'canvas':
                return OntologySDK.fetch(wayfinder.links({
                    starts,
                    within: Object.values(constellation.nodes).map(node => node.objectRid),
                }))

            case 'shortest':
                return OntologySDK.fetch(wayfinder.shortestPaths({ starts }))

            case 'shared':
                return OntologySDK.fetch(wayfinder.sharedNeighbors({ starts }))
        }
    }



    private setTraversing(traversing: boolean): void {
        this.sdk.setState(state => {
            state.view.traversing = traversing
        })
    }
}
