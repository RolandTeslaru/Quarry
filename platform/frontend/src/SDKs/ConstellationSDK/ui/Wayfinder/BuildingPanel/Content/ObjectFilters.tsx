import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { FilterButton, FilterList, FilterRow } from '@/SDKs/OntologySDK/ui/ObjectFilters/ObjectTypeFilters/FilterRows'
import { ObjectTypeFilters } from '@/SDKs/OntologySDK/ui/ObjectFilters/ObjectTypeFilters'
import { ObjectTypePickerDropdown } from '@/SDKs/OntologySDK/ui/ObjectTypePickerDropdown'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'

import Wayfinder = Ontology.Wayfinder

interface Props {
    types:    Wayfinder.Relationships['types']
    include:  (rid: Ontology.ObjectType.Rid) => boolean
    value:    Wayfinder.Start
    onChange: (value: Wayfinder.Start) => void
}



export function ObjectFilters({ types, include, value, onChange }: Props) {

    const [target, ...others] = value.types
    const conditions          = value.filters.filter(filter => filter.on === 'object')
    const linkConditions      = value.filters.filter(filter => filter.on === 'link')

    function changeTypes(rids: Ontology.ObjectType.Rid[]) {
        onChange({
            types:   rids,
            filters: linkConditions,
        })
    }

    function changeConditions(filters: Ontology.Query.Filter.Property[]) {
        const next = filters.map(filter => ({
            ...filter,
            on: 'object' as const,
        }))

        onChange({
            ...value,
            filters: [...linkConditions, ...next],
        })
    }

    const picker = {
        include,
        multiple:     true as const,
        side:         'left' as const,
        value:        value.types,
        onChange:     changeTypes,
        changeNotice: conditions.length
            ? 'Changing the object types will clear the property filters.'
            : undefined,
    }

    if (!target)
        return (
            <ObjectTypePickerDropdown {...picker}>
                <Button size='xs' variant='minimal' icon='filter' className='m-1 self-start'>Filter by type</Button>
            </ObjectTypePickerDropdown>
        )

    const typeRow = (
        <FilterRow name='Type' onRemove={() => changeTypes([])}>
            <ObjectTypePickerDropdown {...picker}>
                <FilterButton
                    name='Type'
                    condition={`is ${getTypeNames(value.types, types)}`}
                    icons={value.types.map(rid => types[rid] && (
                        <ObjectTypeIcon key={rid} ui={types[rid].ui} size={18} />
                    ))}
                />
            </ObjectTypePickerDropdown>
        </FilterRow>
    )

    if (others.length)
        return (
            <>
                <FilterList>{typeRow}</FilterList>
                <p className='px-2.5 py-1.5 type-secondary'>Select one object type to filter its properties.</p>
            </>
        )

    return (
        <ObjectTypeFilters rid={target} filters={conditions} onChange={changeConditions}>
            {typeRow}
        </ObjectTypeFilters>
    )
}



export function getTypeNames(rids: Ontology.ObjectType.Rid[], types: Wayfinder.Relationships['types']): string {
    return rids.map(rid => types[rid]?.name ?? 'Unavailable').join(' or ')
}



export function getSummary({ types: rids, filters }: Wayfinder.Start, types: Wayfinder.Relationships['types']): string[] {

    const parts = [getTypeNames(rids, types) || 'Any object type']
    const count = filters.filter(filter => filter.on === 'object').length

    if (count)
        parts.push(count === 1 ? '1 filter' : `${count} filters`)

    return parts
}
