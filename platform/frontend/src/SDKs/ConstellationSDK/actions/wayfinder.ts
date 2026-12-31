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



    public update(changes: Partial<Wayfinder.Search>): void {
        this.sdk.setState(({ view }) => {
            Object.assign(view.search.search, changes)
        })
    }



    public startHere(): Promise<void> {
        return this.placeSelection((search, objects) => {

            const [first, ...others] = search.steps
            const sameType = search.start.types.length === 1 && search.start.types[0] === objects.types[0]

            return {
                ...search,
                start: objects,
                steps: [sameType ? first : Wayfinder.clearLinks(first), ...others],
            }
        })
    }



    public addStepHere(): Promise<void> {
        return this.placeSelection((search, objects) => ({
            ...search,
            steps: Wayfinder.insertStep(search.steps, {
                ...Wayfinder.createStep(),
                ...objects,
            }),
        }))
    }



    public endHere(): Promise<void> {
        return this.placeSelection((search, objects) => ({
            ...search,
            steps: [
                ...search.steps.slice(0, -1),
                {
                    ...Wayfinder.createStep(),
                    ...objects,
                },
            ],
        }))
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



    // Puts the selected objects somewhere in the open search, and shows it.
    private async placeSelection(
        place: (search: Wayfinder.Search, objects: Wayfinder.Start) => Wayfinder.Search,
    ): Promise<void> {

        const constellation = this.sdk.state.constellation!

        const selected      = this.sdk.selectors.getSelectedObjects(constellation)
        const objectTypeRid = OObject.getTypeRid(selected[0])

        this.setTraversing(true)

        try {
            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType.get(objectTypeRid))

            if (this.sdk.state.constellation!.meta.rid !== constellation.meta.rid)
                return

            const keys   = selected.map(rid => OObject.getPrimaryKey(rid))
            const filter = Wayfinder.createKeyFilter(objectType, objectType.primaryKey, keys)

            const objects: Wayfinder.Start = {
                types:   [objectTypeRid],
                filters: [{
                    ...filter,
                    on: 'object',
                }],
            }

            this.sdk.actions.view.setDetails(null)

            this.open(place(this.sdk.state.view.search.search, objects))
        }
        catch (error) {
            this.log.error('placing the selection failed', describeError(error))
            NotificationSDK.toast.error("Couldn't add to the search", {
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
                return OntologySDK.fetch(wayfinder.getNeighbors({ starts }))

            case 'canvas':
                return OntologySDK.fetch(wayfinder.getLinks({
                    starts,
                    within: Object.values(constellation.nodes).map(node => node.objectRid),
                }))

            case 'shortest':
                return OntologySDK.fetch(wayfinder.getShortestPaths({ starts }))

            case 'shared':
                return OntologySDK.fetch(wayfinder.getSharedNeighbors({ starts }))
        }
    }



    private setTraversing(traversing: boolean): void {
        this.sdk.setState(state => {
            state.view.traversing = traversing
        })
    }
}
