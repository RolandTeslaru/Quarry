import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'

import Wayfinder = Ontology.Wayfinder
import OObject   = Ontology.Object

interface Group {
    // Undefined: the server has no value for them, because they're gone or can't be read.
    value: Ontology.Property.Value | undefined
    rids:  OObject.Rid[]
}

interface Props {
    starts:   OObject.Rid[]
    types:    Wayfinder.Graph['types']
    onSelect: (objects: OObject.Rid[]) => void
}



export function Histogram({ starts, types, onSelect }: Props) {

    const [property, setProperty] = useState('objectType')
    const selected = new Set(starts.map(start => OObject.getTypeRid(start)))
    const rid      = selected.size === 1 ? [...selected][0] : null

    const [, [definition, histogram]] = OntologySDK.useWith(
        () => null,
        query => [
            query.objectType.get(rid),
            {
                ...query.object.group({
                    rids:     starts,
                    property: property as Ontology.Property.ApiName,
                }),
                enabled: property !== 'objectType',
            },
        ],
    )

    if (definition.isLoading || histogram.isLoading)
        return <Skeleton className='mb-3 h-28' />

    if (definition.isError || histogram.isError)
        return <ErrorNotice error={definition.error ?? histogram.error} />

    const type   = definition.data
    const groups = property === 'objectType'
        ? getTypeGroups(starts)
        : getPropertyGroups(starts, histogram.data ?? [])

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
                {groups.map(({ value, rids }) => (
                    <Button
                        key={JSON.stringify(value) ?? 'unavailable'}
                        variant='minimal'
                        className='w-full justify-start gap-2 px-2'
                        onClick={() => onSelect(rids)}
                    >
                        <span className='min-w-0 flex-1 truncate text-left'>{getLabel(value)}</span>
                        <span className='type-secondary tabular-nums'>{number(rids.length)}</span>
                        <span className='h-2 w-24 overflow-hidden rounded-sm bg-secondary'>
                            <span
                                className='block h-full bg-primary/70'
                                style={{ width: `${100 * rids.length / starts.length}%` }}
                            />
                        </span>
                    </Button>
                ))}
            </div>
        </section>
    )
}



function getTypeGroups(starts: OObject.Rid[]): Group[] {

    const byType: Record<Ontology.ObjectType.Rid, OObject.Rid[]> = {}

    for (const start of starts) {
        const typeRid = OObject.getTypeRid(start)

        byType[typeRid] ??= []
        byType[typeRid].push(start)
    }

    return Object.entries(byType)
        .map(([value, rids]) => ({ value, rids }))
        .sort((a, b) => b.rids.length - a.rids.length)
}



function getPropertyGroups(starts: OObject.Rid[], groups: Group[]): Group[] {

    const found   = new Set(groups.flatMap(group => group.rids))
    const missing = starts.filter(start => !found.has(start))

    if (!missing.length)
        return groups

    return [
        ...groups,
        {
            value: undefined,
            rids:  missing,
        },
    ]
}
