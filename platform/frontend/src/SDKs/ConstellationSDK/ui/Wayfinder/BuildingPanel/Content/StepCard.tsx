import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Select } from '@quarry/standard-ui/foundations/select'
import { ConstellationSDK } from '../../../../sdk'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'
import { StepLinks } from './StepLinks'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

interface Props {
    relationships: Wayfinder.Relationships
    hops:          Hop.Details[]        // the ways it can go
    index:         number
}



export function StepCard({ relationships, hops, index }: Props) {

    const { types } = relationships

    const [step, length, isMinimized] = ConstellationSDK.useStore(s => [
        s.wayfinder.search.steps[index],
        s.wayfinder.search.steps.length,
        s.wayfinder.minimized.has(index),
    ])

    const { actions } = ConstellationSDK

    const isLast   = index === length - 1
    const selected = new Set(step.hops.map(Hop.getKey))
    const options  = hops.filter(hop => !selected.size || selected.has(Hop.getKey(hop)))
    const targets  = new Set(options.map(option => option.target))
    const summary  = getSummary(step, types)

    if (step.optional)
        summary.push('can be skipped')

    if (step.repeat > 1)
        summary.push(`repeats up to ${step.repeat} times`)

    let title = `Step ${index + 1}`

    if (isLast)
        title = 'End'

    let handleRemove: (() => void) | undefined

    // A search has at least one step.
    if (length > 1)
        handleRemove = () => actions.wayfinder.removeStep(relationships.hops, index)

    return (
        <>
            <div className='relative flex justify-center py-4'>
                <span className='absolute inset-y-0 left-1/2 border-l-2' />
                <StepLinks hops={hops} value={step} onChange={changes => actions.wayfinder.setStepLinks(index, changes)} />
            </div>

            <Node
                title={title}
                summary={summary}
                flagClassName='text-primary'
                minimized={isMinimized}
                onToggle={() => actions.wayfinder.toggleMinimized(index)}
                onRemove={handleRemove}
            >
                <ObjectFilters
                    types={types}
                    include={rid => targets.has(rid)}
                    value={step}
                    onChange={({ types, filters }) => actions.wayfinder.updateStep(index, {
                        types,
                        filters,
                    })}
                />

                <div className='flex items-center gap-2 border-t py-1 pr-1 pl-2.5 type-secondary'>
                    <label className='mr-auto flex items-center gap-1.5'>
                        <Checkbox
                            checked={step.optional}
                            onCheckedChange={checked => actions.wayfinder.updateStep(index, { optional: checked === true })}
                        />
                        Allow skip
                    </label>
                    Repeat
                    <Select.Root
                        value={String(step.repeat)}
                        onValueChange={repeat => actions.wayfinder.updateStep(index, { repeat: Number(repeat) })}
                    >
                        <Select.Trigger size='xs' className='w-14' aria-label='Maximum visits'>
                            <Select.Value />
                        </Select.Trigger>
                        <Select.Content>
                            {Array.from({ length: Wayfinder.MAX_DEPTH }, (_, n) => (
                                <Select.Item key={n} value={String(n + 1)}>{n + 1}</Select.Item>
                            ))}
                        </Select.Content>
                    </Select.Root>
                </div>

                {step.optional && !isLast && (
                    <Select.Root
                        value={String(step.skipThrough ?? index)}
                        onValueChange={through => actions.wayfinder.updateStep(index, { skipThrough: Number(through) })}
                    >
                        <Select.Trigger size='sm' aria-label='Skip through' className='mx-1 mb-1 w-auto'><Select.Value /></Select.Trigger>
                        <Select.Content>
                            {Array.from({ length: length - index }, (_, n) => (
                                <Select.Item key={n} value={String(index + n)}>
                                    {n === 0 ? 'Skip this step' : `Skip through step ${index + n + 1}`}
                                </Select.Item>
                            ))}
                        </Select.Content>
                    </Select.Root>
                )}

                {index > 0 && step.repeat > 1 && (
                    <Select.Root
                        value={String(step.repeatFrom ?? index)}
                        onValueChange={from => actions.wayfinder.updateStep(index, { repeatFrom: Number(from) })}
                    >
                        <Select.Trigger size='sm' aria-label='Repeat from' className='mx-1 mb-1 w-auto'><Select.Value /></Select.Trigger>
                        <Select.Content>
                            {Array.from({ length: index + 1 }, (_, n) => (
                                <Select.Item key={n} value={String(n)}>
                                    {n === index ? 'Repeat this step' : `Repeat section from step ${n + 1}`}
                                </Select.Item>
                            ))}
                        </Select.Content>
                    </Select.Root>
                )}
            </Node>
        </>
    )
}
