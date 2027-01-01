import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { describeError, errorMessage } from '@/SDKs/api'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { reducers } from '../reducers'
import type { StepLinksChange } from '../reducers/wayfinder'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'

import OObject   = Ontology.Object
import Wayfinder = Ontology.Wayfinder

export class WayfinderActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.Wayfinder')

    // Stops a run before its next path.
    private paused = false



    public open(search?: Wayfinder.Search): void {
        this.sdk.setState(s => reducers.wayfinder.open(s, search))
    }



    // ── Building ─────────────────────────────────────────────────────────────────────────────────────────────────────

    public rename(name: string): void {
        this.sdk.setState(s => reducers.wayfinder.rename(s, name))
    }



    public setStart(start: Wayfinder.Start): void {
        this.sdk.setState(s => reducers.wayfinder.setStart(s, start))
    }



    public addStep(): void {
        this.sdk.setState(s => reducers.wayfinder.addStep(s))
    }



    public updateStep(index: number, changes: Partial<Wayfinder.Step>): void {
        this.sdk.setState(s => reducers.wayfinder.updateStep(s, index, changes))
    }



    public setStepLinks(index: number, changes: StepLinksChange): void {
        this.sdk.setState(s => reducers.wayfinder.setStepLinks(s, index, changes))
    }



    public removeStep(hops: Wayfinder.Hop.Details[], index: number): void {
        this.sdk.setState(s => reducers.wayfinder.removeStep(s, hops, index))
    }



    public toggleMinimized(position: number): void {
        this.sdk.setState(s => reducers.wayfinder.toggleMinimized(s, position))
    }



    // ── From the selection ───────────────────────────────────────────────────────────────────────────────────────────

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



    // ── Saved searches ───────────────────────────────────────────────────────────────────────────────────────────────

    // A search already saved under this name is replaced.
    public save(): void {

        const { document, wayfinder } = this.sdk.state

        const { search } = wayfinder

        const others = document!.searches.filter(({ name }) => name !== search.name)

        this.sdk.actions.document.setSearches([...others, search])

        NotificationSDK.toast.success(`Saved search ${search.name}`)
    }



    public removeSaved(search: Wayfinder.Search): void {

        const { searches } = this.sdk.state.document!

        this.sdk.actions.document.setSearches(searches.filter(({ name }) => name !== search.name))
    }



    // ── Staging ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // Works out the paths to run. False when there's nothing to start from.
    public stage(hops: Wayfinder.Hop.Details[]): boolean {

        const { start, steps } = this.sdk.state.wayfinder.search

        const startMissing = !start.types.length

        this.sdk.setState(s => {
            reducers.wayfinder.setStartMissing(s, startMissing)

            if (!startMissing)
                reducers.wayfinder.stage(s, Wayfinder.planPaths(hops, start, steps))
        })

        return !startMissing
    }



    public togglePath(index: number): void {
        this.sdk.setState(s => reducers.wayfinder.togglePath(s, index))
    }



    public setPauseOnMatch(pauseOnMatch: boolean): void {
        this.sdk.setState(s => reducers.wayfinder.setPauseOnMatch(s, pauseOnMatch))
    }



    // Runs the ticked paths that haven't yet, one by one.
    public async run(): Promise<void> {

        const { id, run } = this.sdk.state.wayfinder

        const { plan, included, results } = run!

        this.paused = false

        this.sdk.setState(s => reducers.wayfinder.setRunning(s, true))

        for (const [index, path] of plan.paths.entries()) {
            if (this.paused)
                break

            if (!included.has(index) || results[index])
                continue

            let result: ConstellationSDK.Wayfinder.Run.Result

            try {
                result = await OntologySDK.fetch(OntologySDK.query.wayfinder.getPaths(path))
            }
            catch (error) {
                result = {
                    links:   [],
                    partial: false,
                    error:   errorMessage(error),
                }
            }

            const { wayfinder } = this.sdk.state

            // Another search was opened meanwhile.
            if (wayfinder.id !== id)
                return

            this.sdk.setState(s => reducers.wayfinder.setResult(s, index, result))

            if (result.links.length && wayfinder.run!.pauseOnMatch)
                break
        }

        this.sdk.setState(s => reducers.wayfinder.setRunning(s, false))
    }



    public pause(): void {
        this.paused = true
    }



    public clearResults(): void {
        this.sdk.setState(s => reducers.wayfinder.clearResults(s))
    }



    // Puts the selected objects somewhere in the open search, and shows it.
    private async placeSelection(
        place: (search: Wayfinder.Search, objects: Wayfinder.Start) => Wayfinder.Search,
    ): Promise<void> {

        const document = this.sdk.state.document!

        const selected      = this.sdk.selectors.getSelectedObjects(document)
        const objectTypeRid = OObject.getTypeRid(selected[0])

        this.sdk.actions.setTraversing(true)

        try {
            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType.get(objectTypeRid))

            if (this.sdk.state.document!.meta.rid !== document.meta.rid)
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

            this.sdk.actions.setDetails(null)

            this.open(place(this.sdk.state.wayfinder.search, objects))
        }
        catch (error) {
            this.log.error('placing the selection failed', describeError(error))
            NotificationSDK.toast.error("Couldn't add to the search", {
                description: errorMessage(error),
            })
        }
        finally {
            this.sdk.actions.setTraversing(false)
        }
    }
}
