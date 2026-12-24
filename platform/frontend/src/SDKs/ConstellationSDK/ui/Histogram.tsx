import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'
import { getItemsByObject } from '../selectors'

import Wayfinder = Ontology.Wayfinder
import Reference = Ontology.Object.Reference

interface Props {
    starts:   Reference[]
    types:    Wayfinder.Graph['types']
    onSelect: (objects: Reference[]) => void
}



export function Histogram({ starts, types, onSelect }: Props) {

    const [property, setProperty] = useState('objectType')
    const selected = new Set(starts.map(object => object.objectTypeRid))
    const rid      = selected.size === 1 ? starts[0].objectTypeRid : null

    const [, [definition, valuesRequest]] = OntologySDK.useWith(
        () => null,
        query => [
            query.objectType(rid),
            {
                ...query.wayfinder.objects({ starts }),
                enabled: property !== 'objectType',
            },
        ],
    )

    if (definition.isLoading || valuesRequest.isLoading)
        return <Skeleton className='mb-3 h-28' />

    if (definition.isError || valuesRequest.isError)
        return <ErrorNotice error={definition.error ?? valuesRequest.error} />

    const type  = definition.data
    const items = getItemsByObject(valuesRequest.data?.items ?? [])

    const groups = new Map<Ontology.Property.Value | undefined, Reference[]>()

    for (const object of starts) {
        const item = items[Reference.getKey(object)]
        let value: Ontology.Property.Value | undefined = object.objectTypeRid

        if (property !== 'objectType')
            value = item?.properties[property as Ontology.Property.ApiName]

        const group = groups.get(value) ?? []

        group.push(object)
        groups.set(value, group)
    }

    function getLabel(value: Ontology.Property.Value | undefined) {
        if (property === 'objectType')
            return types[value as Ontology.ObjectType.Rid]?.name ?? 'Unavailable'

        if (value === undefined)
            return 'Unavailable'

        if (value === null)
            return 'Missing'

        if (value === 'Missing' || value === 'Unavailable')
            return JSON.stringify(value)

        return String(value)
    }

    const values = [...groups].sort((a, b) => b[1].length - a[1].length)

    return (
        <section className='mb-3 flex flex-col gap-2 border-b pb-3'>
            <h3 className='type-section-title'>{number(starts.length)} objects</h3>
            <Select.Root value={property} onValueChange={setProperty}>
                <Select.Trigger aria-label='Group selection by'><Select.Value /></Select.Trigger>
                <Select.Content>
                    <Select.Item value='objectType'>Object type</Select.Item>
                    {type && Object.entries(type.properties).map(([name, definition]) => (
                        <Select.Item key={name} value={name}>{definition.displayName}</Select.Item>
                    ))}
                </Select.Content>
            </Select.Root>

            <div className='max-h-44 overflow-y-auto'>
                {values.map(([value, objects]) => (
                    <Button
                        key={JSON.stringify(value) ?? 'unavailable'}
                        variant='minimal'
                        className='w-full justify-start gap-2 px-2'
                        onClick={() => onSelect(objects)}
                    >
                        <span className='min-w-0 flex-1 truncate text-left'>{getLabel(value)}</span>
                        <span className='type-secondary tabular-nums'>{number(objects.length)}</span>
                        <span className='h-2 w-24 overflow-hidden rounded-sm bg-secondary'>
                            <span
                                className='block h-full bg-primary/70'
                                style={{ width: `${100 * objects.length / starts.length}%` }}
                            />
                        </span>
                    </Button>
                ))}
            </div>
        </section>
    )
}
