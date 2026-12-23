import type { ReactNode } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import type { ObjectCondition } from '@/SDKs/OntologySDK/dialogs/object-selector-dialog'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { describeCondition, FilterEditor } from '@/SDKs/OntologySDK/ui/ObjectSearch/Filters'
import { ErrorNotice } from '@/components/ErrorNotice'
import { FilterButton, FilterList, FilterRow, FilterRowSkeleton } from './FilterList'

import Condition   = Ontology.Wayfinder.Condition
import Instance    = Ontology.Object.Instance
import LinkType    = Ontology.LinkType
import Quicksearch = Ontology.Quicksearch
import Reference   = Ontology.Object.Reference
import Wayfinder   = Ontology.Wayfinder

type References = Record<Ontology.Property.ApiName, Ontology.ObjectType.Rid>

const MAX_TITLES = 3

interface Props {
    on:       Condition['on']
    filters:  Condition[]
    onChange: (filters: Condition[]) => void

    // Rows that come before the property filters.
    children?: ReactNode
}



export function StepFilters({ rid, ...props }: Props & { rid: Ontology.ObjectType.Rid }) {

    const [, [type]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(rid)],
    )

    if (type.isPending)
        return (
            <>
                <FilterList>
                    {props.children}
                    {props.filters.map((filter, index) => (
                        filter.on === props.on && <FilterRowSkeleton key={index} />
                    ))}
                </FilterList>
                <Skeleton className='m-1 h-6 w-20' />
            </>
        )

    if (type.isError)
        return <ErrorNotice error={type.error} />

    return <TypeFilters {...props} objectType={type.data} />
}



function TypeFilters({ objectType, on, filters, onChange, children }: Props & { objectType: Ontology.ObjectType }) {

    const { rid, primaryKey, properties } = objectType

    const [, [linkTypes]] = OntologySDK.useWith(
        () => null,
        query => [query.linkTypes],
    )

    const own        = filters.filter(filter => filter.on === on)
    const references = getReferences(objectType, linkTypes.data ?? [])
    const starts     = own.flatMap(filter => getObjects(filter, references))

    const [, [selection]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.objects({ starts })],
    )

    const objects: Record<string, Instance> = {}

    for (const item of selection.data?.items ?? [])
        objects[Reference.getKey(item.object)] = item

    const type: Quicksearch.Filter = {
        type: 'objectType',
        rids: [rid],
    }

    // The editor offers values and properties for the object type its first filter names.
    const request: Quicksearch.Request = {
        text:    '',
        page:    FIRST_PAGE,
        filters: [type, ...own],
    }

    function change(next: Quicksearch.Filter[]) {
        const conditions = filters.filter(filter => filter.on !== on)

        for (const filter of next)
            if (filter.type === 'property')
                conditions.push({
                    ...filter,
                    on,
                })

        onChange(conditions)
    }

    function selectReference(property: Ontology.Property.ApiName) {
        const position = own.findIndex(filter => filter.property === property)
        const current  = position === -1 ? undefined : own[position]
        const others   = own.filter(filter => filter !== current)

        const locked: Quicksearch.Filter[] = [{
            type: 'objectType',
            rids: [references[property]],
        }]

        if (property === primaryKey)
            locked.push(...others)
        else if (others.length)
            locked.push({
                type:          'referencedBy',
                objectTypeRid: rid,
                property,
                filters:       others,
            })

        function select(condition: ObjectCondition) {
            const filter = getFilter(objectType, property, condition)
            const next: Quicksearch.Filter[] = [...others]

            if (filter)
                next.splice(position === -1 ? next.length : position, 0, filter)

            change(next)
        }

        OntologySDK.dialogs.object.openSelector({
            filters:          locked,
            conditions:       getConditions(objectType, property),
            property:         properties[property].displayName,
            initialCondition: current && getCondition(current, references, objects),
            onSelect:         select,
        })
    }

    const editor = {
        request,
        objectType,
        references,
        types:             undefined,
        placement:         'left' as const,
        onChange:          change,
        onSelectReference: selectReference,
    }

    // The editor's form opens in a portal, but its submit still bubbles to the search's form.
    return (
        <div className='flex flex-col items-start' onSubmit={event => event.stopPropagation()}>
            <FilterList>
                {children}

                {own.map((filter, index) => {
                    const { property } = filter
                    const label = properties[property]?.displayName ?? property

                    let button = (
                        <FilterEditor {...editor} position={index + 1}>
                            <FilterButton name={label} condition={describeCondition(filter)} />
                        </FilterEditor>
                    )

                    if (references[property])
                        button = (
                            <FilterButton
                                name={label}
                                condition={describeReference(filter, references, objects)}
                                disabled={selection.isLoading}
                                onClick={() => selectReference(property)}
                            />
                        )

                    return (
                        <FilterRow
                            key={index}
                            name={label}
                            onRemove={() => onChange(filters.filter(item => item !== filter))}
                        >
                            {button}
                        </FilterRow>
                    )
                })}
            </FilterList>

            {selection.isError && <ErrorNotice error={selection.error} />}

            <FilterEditor {...editor} position={own.length + 1}>
                <Button
                    size='xs'
                    variant='minimal'
                    icon='filter'
                    className='m-1'
                    disabled={linkTypes.isPending}
                >
                    Add filter
                </Button>
            </FilterEditor>
        </div>
    )
}



// The object type each key property points to: its own for the primary key, the linked one for a foreign key.
function getReferences(objectType: Ontology.ObjectType, linkTypes: LinkType[]): References {

    const references: References = {}

    for (const linkType of linkTypes)
        for (const { holderRid, property, targetRid } of LinkType.getForeignKeys(linkType))
            if (holderRid === objectType.rid)
                references[property] = targetRid

    references[objectType.primaryKey] = objectType.rid

    return references
}



function getObjects(filter: Condition, references: References): Reference[] {

    const objectTypeRid = references[filter.property]

    if (!objectTypeRid || filter.operator !== 'in')
        return []

    return filter.values.map(value => ({
        objectTypeRid,
        primaryKey: Ontology.Object.PK.parse(String(value)),
    }))
}



function getConditions({ primaryKey, properties }: Ontology.ObjectType, property: Ontology.Property.ApiName) {

    const conditions: ObjectCondition['operator'][] = ['in']

    if (properties[property].type === 'string')
        conditions.push('contains')

    if (property !== primaryKey)
        conditions.push('present', 'missing')

    return conditions
}



function getCondition(
    filter:     Condition,
    references: References,
    objects:    Record<string, Instance>,
): ObjectCondition | undefined {
    switch (filter.operator) {
        case 'in':
            return {
                operator: 'in',
                objects:  getObjects(filter, references).flatMap(object => objects[Reference.getKey(object)] ?? []),
            }
        case 'contains':
            return {
                operator: 'contains',
                value:    filter.value,
            }
        case 'present':
        case 'missing':
            return { operator: filter.operator }
    }
}



// Null once every object is unselected.
function getFilter(
    objectType: Ontology.ObjectType,
    property:   Ontology.Property.ApiName,
    condition:  ObjectCondition,
): Quicksearch.PropertyFilter | null {

    if (condition.operator !== 'in')
        return {
            type:          'property',
            objectTypeRid: objectType.rid,
            property,
            ...condition,
        }

    if (!condition.objects.length)
        return null

    return Wayfinder.createKeyFilter(
        objectType,
        property,
        condition.objects.map(({ object }) => object.primaryKey),
    )
}



function describeReference(filter: Condition, references: References, objects: Record<string, Instance>): string {

    if (filter.operator !== 'in')
        return describeCondition(filter)

    const selected = getObjects(filter, references)

    const titles = selected
        .slice(0, MAX_TITLES)
        .map(object => objects[Reference.getKey(object)]?.title ?? object.primaryKey)

    if (selected.length > MAX_TITLES)
        titles.push(`${selected.length - MAX_TITLES} more`)

    return `is ${titles.join(' or ')}`
}
