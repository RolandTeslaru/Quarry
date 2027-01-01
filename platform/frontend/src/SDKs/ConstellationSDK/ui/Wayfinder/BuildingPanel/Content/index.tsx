import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ConstellationSDK } from '../../../../sdk'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'
import { StepCard } from './StepCard'
import type { StepLinksChange } from './StepLinks'

import Wayfinder = Ontology.Wayfinder

interface Props {
    relationships: Wayfinder.Relationships
    startMissing:  boolean
}

// Where the start is among the minimized cards; a step is at its index.
const START = -1



// The search's cards: where it starts, then each step.
export function Content({ relationships, startMissing }: Props) {

    const { types, hops } = relationships

    const search = ConstellationSDK.useStore(state => state.view.search.search)

    const { start, steps } = search
    const { wayfinder }    = ConstellationSDK.actions

    const [minimized, setMinimized] = useState<ReadonlySet<number>>(new Set())

    const choices = Wayfinder.getStepHops(hops, search)

    // An object that stores a link is the line between two others, so a search doesn't start from one.
    const startTypes = new Set(hops.filter(hop => !hop.origin).map(hop => hop.source))

    function handleToggle(position: number) {
        const next = new Set(minimized)

        if (next.has(position))
            next.delete(position)
        else
            next.add(position)

        setMinimized(next)
    }

    function handleStepChange(index: number, step: Wayfinder.Step) {
        const next = [...steps]

        next[index] = step
        wayfinder.update({ steps: next })
    }

    // The links also say what they start from, which fills in the card before when it has no type.
    function handleLinksChange(index: number, changes: StepLinksChange) {
        const sources = getSources(changes)
        const next    = [...steps]

        next[index] = { ...steps[index], ...changes }

        if (index === 0) {
            if (start.types.length || !sources.length)
                return wayfinder.update({ steps: next })

            return wayfinder.update({
                start: { ...start, types: sources },
                steps: next,
            })
        }

        const previous = steps[index - 1]

        // Skipped or repeated, a step also lets through objects these links don't start from.
        const isPlain = !previous.optional && previous.repeat === 1

        if (isPlain && !previous.types.length)
            next[index - 1] = { ...previous, types: sources }

        wayfinder.update({ steps: next })
    }

    // The steps after it move up by one, minimized or not.
    function handleStepRemove(index: number) {
        const next = new Set<number>()

        for (const position of minimized) {
            if (position < index)
                next.add(position)

            if (position > index)
                next.add(position - 1)
        }

        setMinimized(next)
        wayfinder.update({ steps: Wayfinder.removeStep(hops, search, index) })
    }

    function handleStepAdd() {
        wayfinder.update({ steps: [...steps, Wayfinder.createStep()] })
    }

    return (
        <div className='surface-content min-h-0 flex-1 overflow-y-auto p-3'>
            <Node title='Start' flagClassName='text-emerald-500'
                summary={getSummary(start, types)}
                minimized={minimized.has(START)}
                onToggle={() => handleToggle(START)}
            >
                <ObjectFilters
                    types={types}
                    include={rid => startTypes.has(rid)}
                    value={start}
                    onChange={start => wayfinder.update({ start })}
                />
            </Node>

            {startMissing && !start.types.length && (
                <p role='alert' className='mt-1 type-secondary text-destructive'>Choose what to start from.</p>
            )}

            {steps.map((step, index) => (
                <StepCard
                    key={index}
                    types={types}
                    hops={choices[index]}
                    index={index}
                    length={steps.length}
                    minimized={minimized.has(index)}
                    value={step}
                    onChange={step => handleStepChange(index, step)}
                    onRemove={() => handleStepRemove(index)}
                    onToggle={() => handleToggle(index)}
                    onLinksChange={changes => handleLinksChange(index, changes)}
                />
            ))}

            <div className='mt-4 flex justify-center'>
                <Button size='sm' icon='plus' disabled={steps.length >= Wayfinder.MAX_DEPTH} onClick={handleStepAdd}>
                    Add step
                </Button>
            </div>
        </div>
    )
}



// The object types the links set out from, on their way to the step's.
function getSources({ hops, types }: StepLinksChange): Ontology.ObjectType.Rid[] {

    const taken = hops.filter(hop => !types.length || types.includes(hop.target))

    return [...new Set(taken.map(hop => hop.source))]
}
