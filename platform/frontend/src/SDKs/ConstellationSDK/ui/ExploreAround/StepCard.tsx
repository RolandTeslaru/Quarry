import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ObjectIntersection } from './ObjectIntersection'

import Wayfinder = Ontology.Wayfinder

interface Props {
    graph:    Wayfinder.Graph
    index:    number
    length:   number
    value:    Wayfinder.Step
    onChange: (step: Wayfinder.Step) => void
    onRemove: () => void
}

const OPERATORS: Record<Wayfinder.Condition['operator'], string> = {
    equals:   'Equals',
    excludes: 'Does not equal',
    contains: 'Contains',
    atLeast:  'At least',
    below:    'Less than',
    present:  'Is present',
    missing:  'Is missing',
}



export function StepCard({ graph, index, length, value, onChange, onRemove }: Props) {

    const last     = index === length - 1
    const selected = new Set(value.relations.map(Wayfinder.relationKey))
    const types    = new Set(value.types)
    const options  = graph.directions.filter(direction => !selected.size || selected.has(Wayfinder.relationKey(direction)))
    const targets  = new Set(options.map(option => option.target))
    const via      = new Set<Ontology.ObjectType.Rid>()

    for (const relation of options)
        if (relation.via)
            via.add(relation.via)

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

        const relations = graph.directions.filter(item => selected.has(Wayfinder.relationKey(item)))

        update({
            relations,
            types:        [],
            filters:      [],
            intersection: [],
        })
    }

    function toggleType(id: Ontology.ObjectType.Rid) {
        if (types.has(id))
            types.delete(id)
        else
            types.add(id)

        update({
            types: [...types],
            filters: value.filters.filter(filter =>
                filter.on === 'link' || !types.size || types.has(filter.objectTypeRid),
            ),
            intersection: value.intersection.filter(object => !types.size || types.has(object.objectTypeRid)),
        })
    }

    function addFilter(type: Wayfinder.Type, property: Ontology.Property.ApiName, on: Wayfinder.Condition['on']) {
        const filter: Wayfinder.Condition = {
            on,
            property,
            objectTypeRid: type.rid,
            operator:      'equals',
            value:         '',
        }

        update({ filters: [...value.filters, filter] })
    }

    function changeFilter(position: number, changes: Partial<Wayfinder.Condition>) {
        const filters = [...value.filters]

        filters[position] = {
            ...filters[position],
            ...changes,
        }

        update({ filters })
    }

    return (
        <>
            <div className='relative flex justify-center py-3'>
                <span className='absolute inset-y-0 left-1/2 border-l-2' />
                <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                        <Button icon='link' size='sm' endIcon='caret-down' className='max-w-full rounded-full'>
                            <span className='truncate'>{label}</span>
                        </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content>
                        <DropdownMenu.Label>Follow from → to</DropdownMenu.Label>
                        {graph.directions.map(direction => (
                            <DropdownMenu.CheckboxItem
                                key={Wayfinder.relationKey(direction)}
                                checked={selected.has(Wayfinder.relationKey(direction))}
                                onSelect={event => event.preventDefault()}
                                onCheckedChange={() => toggleRelation(direction)}
                            >
                                <span className='flex flex-col'>
                                    {direction.name}
                                    <span className='type-secondary'>
                                        {graph.types[direction.source].name} → {graph.types[direction.target].name}
                                    </span>
                                </span>
                            </DropdownMenu.CheckboxItem>
                        ))}
                    </DropdownMenu.Content>
                </DropdownMenu.Root>
            </div>

            <section className='surface rounded-md border text-sm'>
                <div className='flex items-center gap-2 border-b px-3 py-2'>
                    <Icon name='flag' className='size-3 text-primary' />
                    <h4 className='mr-auto type-column-header'>{last ? 'End' : `Step ${index + 1}`}</h4>
                    {index > 0 && last && (
                        <Button size='icon-xs' variant='minimal' icon='cross' aria-label='Remove step' onClick={onRemove} />
                    )}
                </div>

                <div className='flex flex-col gap-2 p-2.5'>
                    <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                            <Button variant='outlined' className='justify-between' endIcon='caret-down'>
                                <span className='truncate'>
                                    {types.size ? value.types.map(id => graph.types[id]?.name).join(', ') : 'Any object type'}
                                </span>
                            </Button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Content>
                            {[...targets].map(id => (
                                <DropdownMenu.CheckboxItem
                                    key={id}
                                    checked={types.has(id)}
                                    onSelect={event => event.preventDefault()}
                                    onCheckedChange={() => toggleType(id)}
                                >
                                    <ObjectTypeIcon ui={graph.types[id].ui} size={18} />
                                    {graph.types[id].name}
                                </DropdownMenu.CheckboxItem>
                            ))}
                        </DropdownMenu.Content>
                    </DropdownMenu.Root>

                    {value.filters.map((filter, position) => (
                        <div key={position} className='flex flex-col gap-1.5 rounded bg-muted p-2'>
                            <div className='flex items-center justify-between gap-1'>
                                <span className='truncate type-column-header'>
                                    {filter.on === 'link' && 'Via '}
                                    {graph.types[filter.objectTypeRid]?.name} · {filter.property}
                                </span>
                                <Button
                                    variant='minimal'
                                    size='icon-xxs'
                                    icon='cross'
                                    aria-label='Remove filter'
                                    onClick={() => update({ filters: value.filters.filter((_, i) => i !== position) })}
                                />
                            </div>
                            <Select.Root
                                value={filter.operator}
                                onValueChange={operator => changeFilter(position, {
                                    operator: operator as Wayfinder.Condition['operator'],
                                })}
                            >
                                <Select.Trigger aria-label='Operator'><Select.Value /></Select.Trigger>
                                <Select.Content>
                                    {Object.entries(OPERATORS).map(([key, name]) => (
                                        <Select.Item key={key} value={key}>{name}</Select.Item>
                                    ))}
                                </Select.Content>
                            </Select.Root>
                            {filter.operator !== 'present' && filter.operator !== 'missing' && (
                                <Input
                                    size='sm'
                                    aria-label={filter.property}
                                    placeholder='Value or $parameter'
                                    value={filter.value}
                                    onChange={event => changeFilter(position, { value: event.target.value })}
                                />
                            )}
                        </div>
                    ))}

                    <div className='flex flex-wrap gap-1'>
                        <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                                <Button size='xs' variant='minimal' icon='filter'>Add filter</Button>
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Content>
                                {(['object', 'link'] as const).map(on => {
                                    let choices = types.size ? types : targets

                                    if (on === 'link')
                                        choices = via

                                    return [...choices].map(id => (
                                        <DropdownMenu.Sub key={on + id}>
                                            <DropdownMenu.SubTrigger>
                                                {on === 'link' && 'Via '}{graph.types[id]?.name}
                                            </DropdownMenu.SubTrigger>
                                            <DropdownMenu.SubContent>
                                                <FilterProperties
                                                    rid={id}
                                                    onSelect={name => addFilter(graph.types[id], name, on)}
                                                />
                                            </DropdownMenu.SubContent>
                                        </DropdownMenu.Sub>
                                    ))
                                })}
                            </DropdownMenu.Content>
                        </DropdownMenu.Root>

                        <ObjectIntersection
                            types={types.size ? types : targets}
                            objects={value.intersection}
                            onChange={intersection => update({ intersection })}
                        />
                    </div>

                    <div className='flex items-center gap-2 border-t pt-2 type-secondary'>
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
                            <Select.Trigger aria-label='Skip through'><Select.Value /></Select.Trigger>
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
                            <Select.Trigger aria-label='Repeat from'><Select.Value /></Select.Trigger>
                            <Select.Content>
                                {Array.from({ length: index + 1 }, (_, n) => (
                                    <Select.Item key={n} value={String(n)}>
                                        {n === index ? 'Repeat this step' : `Repeat section from step ${n + 1}`}
                                    </Select.Item>
                                ))}
                            </Select.Content>
                        </Select.Root>
                    )}
                </div>
            </section>
        </>
    )
}

interface FilterPropertiesProps {
    rid:      Ontology.ObjectType.Rid
    onSelect: (name: Ontology.Property.ApiName) => void
}



function FilterProperties({ rid, onSelect }: FilterPropertiesProps) {

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(rid)],
    )

    if (request.isPending)
        return <DropdownMenu.Item disabled>Loading properties…</DropdownMenu.Item>

    if (request.isError)
        return <DropdownMenu.Item onSelect={() => void request.refetch()}>Retry loading properties</DropdownMenu.Item>

    return (
        <>
            {Object.entries(request.data.properties).map(([name, property]) => (
                <DropdownMenu.Item key={name} onSelect={() => onSelect(name)}>
                    {property.displayName}
                </DropdownMenu.Item>
            ))}
        </>
    )
}
