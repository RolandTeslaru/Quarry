import { Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../sdk'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

type State = ConstellationSDK.State
type Run   = ConstellationSDK.Wayfinder.Run

// What picking links changes on a step.
export interface StepLinksChange extends Pick<Wayfinder.Step, 'types' | 'filters'> {
    hops: Hop.Details[]
}

// Where the start is among the minimized cards; a step is at its index.
export const START = -1

let opened = 0



export function getInitialWayfinderState(search: Wayfinder.Search = Wayfinder.createSearch()): ConstellationSDK.Wayfinder {
    return {
        id:           ++opened,
        search,
        minimized:    new Set(),
        startMissing: false,
        run:          null,
    }
}



export const wayfinderReducers = {

    open(s: State, search?: Wayfinder.Search): void {
        s.wayfinder        = getInitialWayfinderState(search)
        s.rightSidebarOpen = true
    },



    // ── Building ─────────────────────────────────────────────────────────────────────────────────────────────────────

    rename(s: State, name: string): void {
        s.wayfinder.search.name = name
    },

    setStart(s: State, start: Wayfinder.Start): void {
        s.wayfinder.search.start = start
    },

    setStartMissing(s: State, missing: boolean): void {
        s.wayfinder.startMissing = missing
    },

    addStep(s: State): void {
        s.wayfinder.search.steps.push(Wayfinder.createStep())
    },

    updateStep(s: State, index: number, changes: Partial<Wayfinder.Step>): void {
        Object.assign(s.wayfinder.search.steps[index], changes)
    },

    // The links also say what they start from, which fills in the card before when it has no type.
    setStepLinks(s: State, index: number, changes: StepLinksChange): void {

        const { start, steps } = s.wayfinder.search

        const sources = getSources(changes)

        wayfinderReducers.updateStep(s, index, changes)

        if (index === 0) {
            if (!start.types.length)
                start.types = sources

            return
        }

        const previous = steps[index - 1]

        // Skipped or repeated, a step also lets through objects these links don't start from.
        const isPlain = !previous.optional && previous.repeat === 1

        if (isPlain && !previous.types.length)
            previous.types = sources
    },

    // The steps after it move up by one, minimized or not.
    removeStep(s: State, hops: Hop.Details[], index: number): void {

        const { search, minimized } = s.wayfinder

        search.steps = Wayfinder.removeStep(hops, search, index)

        s.wayfinder.minimized = new Set()

        for (const position of minimized) {
            if (position < index)
                s.wayfinder.minimized.add(position)

            if (position > index)
                s.wayfinder.minimized.add(position - 1)
        }
    },

    toggleMinimized(s: State, position: number): void {
        toggle(s.wayfinder.minimized, position)
    },



    // ── Staging ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // Ready to run, with every path ticked.
    stage(s: State, plan: Run['plan']): void {
        s.wayfinder.run = {
            plan,
            included:     new Set(plan.paths.keys()),
            results:      {},
            running:      false,
            pauseOnMatch: false,
        }
    },

    togglePath(s: State, index: number): void {
        toggle(s.wayfinder.run!.included, index)
    },

    setPauseOnMatch(s: State, pauseOnMatch: boolean): void {
        s.wayfinder.run!.pauseOnMatch = pauseOnMatch
    },

    setRunning(s: State, running: boolean): void {
        s.wayfinder.run!.running = running
    },

    setResult(s: State, index: number, result: ConstellationSDK.Wayfinder.Run.Result): void {
        s.wayfinder.run!.results[index] = result
    },

    clearResults(s: State): void {
        s.wayfinder.run!.results = {}
    },
}

function toggle(positions: Set<number>, position: number): void {
    if (!positions.delete(position))
        positions.add(position)
}



// The object types the links set out from, on their way to the step's.
function getSources({ hops, types }: StepLinksChange): Ontology.ObjectType.Rid[] {

    const taken = hops.filter(hop => !types.length || types.includes(hop.target))

    return [...new Set(taken.map(hop => hop.source))]
}
