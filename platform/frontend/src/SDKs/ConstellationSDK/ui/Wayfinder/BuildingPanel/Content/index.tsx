import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { START } from '../../../../reducers/wayfinder'
import { ConstellationSDK } from '../../../../sdk'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'
import { StepCard } from './StepCard'

import Wayfinder = Ontology.Wayfinder

interface Props {
    relationships: Wayfinder.Relationships
}



// The search's cards: where it starts, then each step.
export function Content({ relationships }: Props) {

    const { types, hops } = relationships

    const [search, isStartMinimized, startMissing] = ConstellationSDK.useStore(s => [
        s.wayfinder.search,
        s.wayfinder.minimized.has(START),
        s.wayfinder.startMissing,
    ])

    const { start, steps } = search
    const { actions }     = ConstellationSDK

    const choices = Wayfinder.getStepHops(hops, search)

    // An object that stores a link is the line between two others, so a search doesn't start from one.
    const startTypes = new Set(hops.filter(hop => !hop.origin).map(hop => hop.source))

    return (
        <div className='surface-content min-h-0 flex-1 overflow-y-auto p-3'>
            <Node title='Start' flagClassName='text-emerald-500'
                summary={getSummary(start, types)}
                minimized={isStartMinimized}
                onToggle={() => actions.wayfinder.toggleMinimized(START)}
            >
                <ObjectFilters
                    types={types}
                    include={rid => startTypes.has(rid)}
                    value={start}
                    onChange={actions.wayfinder.setStart}
                />
            </Node>

            {startMissing && !start.types.length && (
                <p role='alert' className='mt-1 type-secondary text-destructive'>Choose what to start from.</p>
            )}

            {steps.map((_, index) => (
                <StepCard
                    key={index}
                    relationships={relationships}
                    hops={choices[index]}
                    index={index}
                />
            ))}

            <div className='mt-4 flex justify-center'>
                <Button size='sm' icon='plus' disabled={steps.length >= Wayfinder.MAX_DEPTH} onClick={actions.wayfinder.addStep}>
                    Add step
                </Button>
            </div>
        </div>
    )
}
