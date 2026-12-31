import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Select } from '@quarry/standard-ui/foundations/select'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { matchesSearch } from '@/hooks/useSearch'
import { PropertyTypeIcon } from '../PropertyTypeIcon'

import Quicksearch = Ontology.Query.Quicksearch

interface Props {
    request:    Quicksearch.Request
    objectType: Ontology.ObjectType
    position:   number
    property:   Ontology.Property.ApiName
    onBack?:    () => void
    onApply:    (filter: Ontology.Query.Filter) => void
    onCancel:   () => void
}



export function PropertyFilter({ request, objectType, position, property, onBack, onApply, onCancel }: Props) {

    const { type, displayName } = objectType.properties[property]
    const supportsRange         = type !== 'string' && type !== 'boolean'

    const form = useForm<z.input<typeof Ontology.Query.Filter.Schema>, unknown, Ontology.Query.Filter>({
        resolver:      zodResolver(Ontology.Query.Filter.Schema),
        defaultValues: request.filters[position] ?? {
            type:          'property',
            objectTypeRid: objectType.rid,
            property,
            operator:      'in',
            values:        [],
        },
    })

    const operator = form.watch('operator')
    const values   = form.watch('values', [])
    const value    = form.watch('value', '')
    const from     = form.watch('from')
    const to       = form.watch('to')

    const empty = (operator === 'in' && !values.length)
        || (operator === 'contains' && !value.length)
        || (operator === 'range' && from === undefined && to === undefined)

    return (
        <Form.Root {...form}>
            <form onSubmit={form.handleSubmit(onApply)} className='flex min-h-0 flex-col gap-2 px-3 py-1'>
                <div className='flex shrink-0 items-center gap-2'>
                    {onBack && (
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='chevron-left'
                            aria-label='Back'
                            className='-ml-1'
                            onClick={onBack}
                        />
                    )}
                    <PropertyTypeIcon type={type} />
                    <h3 className='min-w-0 flex-1 text-sm leading-4 font-medium wrap-anywhere'>
                        {displayName}
                    </h3>

                    <Form.Field
                        control={form.control}
                        name='operator'
                        render={({ field }) => (
                            <Form.Item className='shrink-0'>
                                <Select.Root value={field.value} onValueChange={field.onChange}>
                                    <Form.Control>
                                        <Select.Trigger size='xs' aria-label='Condition'>
                                            <Select.Value />
                                        </Select.Trigger>
                                    </Form.Control>
                                    <Select.Content size='sm'>
                                        <Select.Item value='in'>Is any of</Select.Item>
                                        {type === 'string' && (
                                            <Select.Item value='contains'>Contains</Select.Item>
                                        )}
                                        {supportsRange && (
                                            <Select.Item value='range'>Is in range</Select.Item>
                                        )}
                                        <Select.Item value='present'>Is present</Select.Item>
                                        <Select.Item value='missing'>Is missing</Select.Item>
                                    </Select.Content>
                                </Select.Root>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />
                </div>

                {operator === 'in' && (
                    <FilterValues
                        request={request}
                        position={position}
                        property={property}
                        values={values}
                        onChange={next => form.setValue('values', next)}
                    />
                )}

                {operator === 'contains' && (
                    <Form.Field
                        control={form.control}
                        name='value'
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Control>
                                    <Input
                                        {...field}
                                        size='sm'
                                        aria-label='Text to match'
                                        placeholder='Text to match…'
                                        maxLength={512}
                                        value={field.value ?? ''}
                                    />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />
                )}

                {operator === 'range' && (['from', 'to'] as const).map(bound => (
                    <Form.Field
                        key={bound}
                        control={form.control}
                        name={bound}
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Label>{bound === 'from' ? 'From (inclusive)' : 'To (exclusive)'}</Form.Label>
                                <Form.Control>
                                    <Input
                                        type={getInputType(type)}
                                        step='any'
                                        value={field.value ?? ''}
                                        onChange={event => {
                                            const { value, valueAsNumber } = event.target

                                            if (!value)
                                                field.onChange(undefined)
                                            else if (type === 'integer' || type === 'double')
                                                field.onChange(valueAsNumber)
                                            else
                                                field.onChange(value)
                                        }}
                                    />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />
                ))}

                <div className='flex shrink-0 justify-end gap-1'>
                    <Button variant='minimal' onClick={onCancel}>Cancel</Button>
                    <Button type='submit' intent='primary' disabled={empty}>Apply</Button>
                </div>
            </form>
        </Form.Root>
    )
}

type Value = NonNullable<Ontology.Property.Value>

interface ValuesProps {
    request:  Quicksearch.Request
    property: Ontology.Property.ApiName
    position: number
    values:   Value[]
    onChange: (values: Value[]) => void
}



function FilterValues({ request, property, position, values, onChange }: ValuesProps) {

    const [search, setSearch] = useState('')

    const [, [options]] = OntologySDK.useWith(
        () => null,
        query => [query.object.getFilterValues({
            text:    request.text,
            filters: request.filters.slice(0, position),
            property,
            search:  '',
            page:    Quicksearch.FilterValues.Request.shape.page.parse({}),
        })],
    )

    if (options.isPending)
        return <ListView.Skeleton onCard checkbox count={6} aria-label='Loading filter values' />

    if (options.isError)
        return (
            <div>
                <ErrorNotice error={options.error} />
                <Button variant='minimal' icon='refresh' onClick={() => void options.refetch()}>Retry</Button>
            </div>
        )

    const selected  = new Set(values)
    const available = new Set(options.data.items)

    // Keep checked values available when a preceding filter changes.
    for (const value of selected)
        available.add(value)

    const visible = Array.from(available).filter(value => matchesSearch(valueLabel(value), search))

    function toggle(value: Value) {
        if (selected.has(value))
            selected.delete(value)
        else
            selected.add(value)

        onChange([...selected])
    }

    return (
        <>
            {(available.size > 8 || search) && (
                <SearchInput
                    size='xs'
                    shape='input'
                    wrapperClassName='shrink-0 [&_svg]:size-3.5'
                    placeholder='Filter values…'
                    aria-label='Filter values'
                    defaultValue={search}
                    onSearch={setSearch}
                />
            )}

            <div
                className='-mx-3 -my-2 max-h-60 scroll-py-2 overflow-y-auto overscroll-contain
                    mask-y-from-[calc(100%-0.5rem)] px-3 py-2'
            >
                {available.size === 0 && <p className='type-secondary'>No values in these results.</p>}

                {available.size > 0 && visible.length === 0 && <p className='type-secondary'>No matching values.</p>}

                <ListView.Root onCard aria-label='Filter values'>
                    <ListView.Body>
                        {visible.map(value => {
                            const label = valueLabel(value)

                            return (
                                <ListView.Row key={String(value)}>
                                    <ListView.Cell className='p-0'>
                                        <label
                                            className='flex h-8 cursor-pointer items-center gap-2 rounded-md px-2
                                                hover:bg-accent'
                                        >
                                            <Checkbox
                                                checked={selected.has(value)}
                                                onCheckedChange={() => toggle(value)}
                                            />
                                            <span className='min-w-0 flex-1 truncate text-sm' title={label}>{label}</span>
                                        </label>
                                    </ListView.Cell>
                                </ListView.Row>
                            )
                        })}
                    </ListView.Body>
                </ListView.Root>
            </div>
        </>
    )
}



function getInputType(type: Ontology.Property.Type) {
    switch (type) {
        case 'date':
            return 'date'
        case 'timestamp':
            return 'datetime-local'
        default:
            return 'number'
    }
}



export function valueLabel(value: Value) {
    return value === '' ? 'Empty string' : String(value)
}
