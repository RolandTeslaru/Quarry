import { useMemo, type ReactNode } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'
import type { ObjectCondition } from '../../../dialogs/ObjectSelector/sdk/conditions'
import { FilterDropdown } from '../FilterDropdown'
import { describeCondition, getPropertyName } from '../names'
import { ObjectFiltersContext } from '../sdk/context'
import { useObjectFiltersSDK } from '../sdk/useObjectFiltersSDK'
import { FilterButton, FilterList, FilterRow, FilterRowSkeleton } from './FilterRows'
import { describeReference, getCondition, getConditions, getFilter } from './key-properties'
import { useReferences } from './useReferences'

import Filter     = Ontology.Query.Filter
import ObjectType = Ontology.ObjectType

interface Props {
    rid:      ObjectType.Rid
    filters:  Filter.Property[]
    onChange: (filters: Filter.Property[]) => void

    // Rows that come before the property filters.
    children?: ReactNode
}



/**
 * The same filters as compact rows, on the properties of one object type. A property that holds an object's key is
 * filtered by picking objects.
 */
export function ObjectTypeFilters({ rid, filters, onChange, children }: Props) {

    const lockedFilters = useMemo((): Filter[] => [{
        type: 'objectType',
        rids: [rid],
    }], [rid])

    const [, [objectType]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(rid)],
    )

    const sdk = useObjectFiltersSDK({
        filters,
        lockedFilters,
        onChange: next => onChange(next.filter(filter => filter.type === 'property')),
    })

    if (objectType.isPending)
        return (
            <>
                <FilterList>
                    {children}
                    {filters.map((_, index) => <FilterRowSkeleton key={index} />)}
                </FilterList>
                <Skeleton className='m-1 h-6 w-20' />
            </>
        )

    if (objectType.isError)
        return <ErrorNotice error={objectType.error} />

    return (
        <ObjectFiltersContext value={sdk}>
            <Rows objectType={objectType.data}>{children}</Rows>
        </ObjectFiltersContext>
    )
}



interface RowsProps {
    objectType: ObjectType
    children:   ReactNode
}



function Rows({ objectType, children }: RowsProps) {

    const [filters, actions] = ObjectFiltersContext.useStore((s, sdk) => [s.filters, sdk.actions])

    const { references, objects, loading, loadingObjects, error } = useReferences(objectType, filters)

    const { rid, primaryKey, properties } = objectType

    // Opens the object selector, limited to what the other filters leave.
    function pickObjects(property: Ontology.Property.ApiName) {
        const position = filters.findIndex(filter => filter.type === 'property' && filter.property === property)
        const current  = filters[position]
        const others   = filters.filter(filter => filter !== current)

        const scope: Filter[] = [{
            type: 'objectType',
            rids: [references[property]],
        }]

        if (property === primaryKey)
            scope.push(...others)
        else if (others.length)
            scope.push({
                type:          'referencedBy',
                objectTypeRid: rid,
                property,
                filters:       others.filter(filter => filter.type === 'property'),
            })

        let initialCondition: ObjectCondition | undefined

        if (current && current.type === 'property')
            initialCondition = getCondition(current, references, objects)

        OntologySDK.dialogs.object.openSelector({
            filters:    scope,
            conditions: getConditions(objectType, property),
            property:   properties[property].displayName,
            initialCondition,
            onSelect:   (condition: ObjectCondition) => {
                const filter = getFilter(objectType, property, condition)

                if (filter && current)
                    actions.set(position, filter)
                else if (filter)
                    actions.set(filters.length, filter)
                else if (current)
                    actions.remove(position)
            },
        })
    }

    const keyProperties = {
        has:      (property: Ontology.Property.ApiName) => references[property] !== undefined,
        onSelect: pickObjects,
    }

    return (
        // The editor's form opens in a portal, but its submit still bubbles to the search's form.
        <div className='flex flex-col items-start' onSubmit={event => event.stopPropagation()}>
            <FilterList>
                {children}

                {filters.map((filter, position) => {
                    if (filter.type !== 'property')
                        return null

                    const { property } = filter
                    const label = getPropertyName(objectType, property)

                    return (
                        <FilterRow key={position} name={label} onRemove={() => actions.remove(position)}>
                            {keyProperties.has(property) && (
                                <FilterButton
                                    name={label}
                                    condition={describeReference(filter, references, objects)}
                                    disabled={loadingObjects}
                                    onClick={() => pickObjects(property)}
                                />
                            )}
                            {!keyProperties.has(property) && (
                                <FilterDropdown side='left' position={position}>
                                    <FilterButton name={label} condition={describeCondition(filter)} />
                                </FilterDropdown>
                            )}
                        </FilterRow>
                    )
                })}
            </FilterList>

            <ErrorNotice error={error} />

            <FilterDropdown side='left' position={filters.length} keyProperties={keyProperties}>
                <Button size='xs' variant='minimal' icon='filter' className='m-1' disabled={loading}>Add filter</Button>
            </FilterDropdown>
        </div>
    )
}
