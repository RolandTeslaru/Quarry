import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'
import { StepFilters } from './StepFilters'

import Wayfinder = Ontology.Wayfinder

interface Props {
    types:      Wayfinder.Relationships['types']
    directions: Wayfinder.Direction[]
    index:      number
    length:     number
    minimized:  boolean
    value:      Wayfinder.Step
    onChange:   (step: Wayfinder.Step) => void
    onRemove:   () => void
    onToggle:   () => void
}



export function StepCard(props: Props) {

    const { types, directions, index, length, minimized, value, onChange, onRemove, onToggle } = props

    const last     = index === length - 1
    const selected = new Set(value.relations.map(Wayfinder.relationKey))
    const options  = directions.filter(direction => !selected.size || selected.has(Wayfinder.relationKey(direction)))
    const targets  = new Set(options.map(option => option.target))
    const via      = new Set<Ontology.ObjectType.Rid>()

    for (const relation of options)
        if (relation.via)
            via.add(relation.via)

    const [through, ...otherVia] = via

    let label = 'Any relationship'

    if (selected.size === 1)
        label = options[0]?.name ?? 'Unavailable relationship'
    else if (selected.size > 1)
        label = `${selected.size} relationships`

    function update(changes: Partial<Wayfinder.Step>) {
        onChange({
            ...value,
            ...changes,
        })
    }

    function toggleRelation(direction: Wayfinder.Direction) {
        const key = Wayfinder.relationKey(direction)

        if (selected.has(key))
            selected.delete(key)
        else
            selected.add(key)

        const relations = directions.filter(item => selected.has(Wayfinder.relationKey(item)))
        const reached   = new Set(relations.map(relation => relation.target))

        update({
            relations,
            types:   reached.size === 1 ? [...reached] : [],
            filters: [],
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
                <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                        <Button icon='link' size='sm' endIcon='caret-down' className='max-w-full rounded-full'>
                            <span className='truncate'>{label}</span>
                        </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content side='left' align='start' sideOffset={10} collisionPadding={12}>
                        <DropdownMenu.Label>Follow from → to</DropdownMenu.Label>
                        {directions.map(direction => (
                            <DropdownMenu.CheckboxItem
                                key={Wayfinder.relationKey(direction)}
                                checked={selected.has(Wayfinder.relationKey(direction))}
                                onSelect={event => event.preventDefault()}
                                onCheckedChange={() => toggleRelation(direction)}
                            >
                                <span className='flex flex-col'>
                                    {direction.name}
                                    <span className='type-secondary'>
                                        {types[direction.source].name} → {types[direction.target].name}
                                    </span>
                                </span>
                            </DropdownMenu.CheckboxItem>
                        ))}
                    </DropdownMenu.Content>
                </DropdownMenu.Root>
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

                {selected.size > 0 && through && !otherVia.length && (
                    <div className='border-t'>
                        <h5 className='px-2.5 py-1.5 type-column-header'>Via {types[through]?.name}</h5>
                        <StepFilters
                            rid={through}
                            on='link'
                            filters={value.filters}
                            onChange={filters => update({ filters })}
                        />
                    </div>
                )}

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
