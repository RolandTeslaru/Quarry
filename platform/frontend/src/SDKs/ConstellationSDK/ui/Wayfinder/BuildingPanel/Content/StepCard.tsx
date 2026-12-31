import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Select } from '@quarry/standard-ui/foundations/select'
import { LinkTypeSelector, type Links } from './LinkTypeSelector'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

interface Props {
    types:     Wayfinder.Relationships['types']
    hops:      Hop.Details[]
    index:     number
    length:    number
    minimized: boolean
    value:     Wayfinder.Step
    onChange:  (step: Wayfinder.Step) => void
    onRemove:  () => void
    onToggle:  () => void
}



export function StepCard(props: Props) {

    const { types, hops, index, length, minimized, value, onChange, onRemove, onToggle } = props

    const last     = index === length - 1
    const selected = new Set(value.hops.map(Hop.getKey))
    const options  = hops.filter(hop => !selected.size || selected.has(Hop.getKey(hop)))
    const targets  = new Set(options.map(option => option.target))

    function update(changes: Partial<Wayfinder.Step>) {
        onChange({
            ...value,
            ...changes,
        })
    }

    function changeLinks({ hops, filters }: Links) {

        const keys    = new Set(hops.map(Hop.getKey))
        const reached = new Set(hops.map(hop => hop.target))
        const objects = value.filters.filter(filter => filter.on === 'object')

        if (keys.size === selected.size && [...keys].every(key => selected.has(key)))
            return update({ filters: [...objects, ...filters] })

        // Other link types can lead to other objects, so the filters on those go.
        update({
            hops,
            filters,
            types: reached.size === 1 ? [...reached] : [],
        })
    }

    const summary = getSummary(value, types)

    if (value.optional)
        summary.push('can be skipped')

    if (value.repeat > 1)
        summary.push(`repeats up to ${value.repeat} times`)

    return (
        <>
            <div className='relative flex justify-center py-4'>
                <span className='absolute inset-y-0 left-1/2 border-l-2' />
                <LinkTypeSelector types={types} hops={hops} value={value} onChange={changeLinks} />
            </div>

            <Node
                title={last ? 'End' : `Step ${index + 1}`}
                summary={summary}
                flagClassName='text-primary'
                minimized={minimized}
                onToggle={onToggle}
                onRemove={length > 1 ? onRemove : undefined}
            >
                <ObjectFilters
                    types={types}
                    include={rid => targets.has(rid)}
                    value={value}
                    onChange={({ types, filters }) => update({
                        types,
                        filters,
                    })}
                />

                <div className='flex items-center gap-2 border-t py-1 pr-1 pl-2.5 type-secondary'>
                    <label className='mr-auto flex items-center gap-1.5'>
                        <Checkbox
                            checked={value.optional}
                            onCheckedChange={checked => update({ optional: checked === true })}
                        />
                        Allow skip
                    </label>
                    Repeat
                    <Select.Root
                        value={String(value.repeat)}
                        onValueChange={repeat => update({ repeat: Number(repeat) })}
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

                {value.optional && !last && (
                    <Select.Root
                        value={String(value.skipThrough ?? index)}
                        onValueChange={through => update({ skipThrough: Number(through) })}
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

                {index > 0 && value.repeat > 1 && (
                    <Select.Root
                        value={String(value.repeatFrom ?? index)}
                        onValueChange={from => update({ repeatFrom: Number(from) })}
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
