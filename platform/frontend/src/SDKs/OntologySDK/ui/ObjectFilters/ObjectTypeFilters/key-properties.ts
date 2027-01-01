import { Ontology } from '@quarry/shared/domain'
import type { ObjectCondition } from '../../../dialogs/ObjectSelector/sdk/conditions'
import { describeCondition } from '../names'

import LinkType  = Ontology.LinkType
import Filter    = Ontology.Query.Filter
import OObject   = Ontology.Object
import Wayfinder = Ontology.Wayfinder

// The object type each property that holds a key points to.
export type References = Record<Ontology.Property.ApiName, Ontology.ObjectType.Rid>

const MAX_TITLES = 3



// Its own for the primary key, the linked one for a foreign key.
export function getReferences(objectType: Ontology.ObjectType, linkTypes: Record<LinkType.Rid, LinkType>): References {

    const references: References = {}

    for (const linkType of Object.values(linkTypes))
        for (const { holderRid, property, targetRid } of LinkType.getForeignKeys(linkType))
            if (holderRid === objectType.rid)
                references[property] = targetRid

    references[objectType.primaryKey] = objectType.rid

    return references
}



export function getObjects(filter: Filter.Property, references: References): OObject.Rid[] {

    const objectTypeRid = references[filter.property]

    if (!objectTypeRid || filter.operator !== 'in')
        return []

    return filter.values.map(value => OObject.createRid(objectTypeRid, OObject.PK.parse(String(value))))
}



export function getConditions({ primaryKey, properties }: Ontology.ObjectType, property: Ontology.Property.ApiName) {

    const conditions: ObjectCondition['operator'][] = ['in']

    if (properties[property].type === 'string')
        conditions.push('contains')

    if (property !== primaryKey)
        conditions.push('present', 'missing')

    return conditions
}



export function getCondition(
    filter:     Filter.Property,
    references: References,
    objects:    Record<OObject.Rid, OObject.Meta>,
): ObjectCondition | undefined {
    switch (filter.operator) {
        case 'in':
            return {
                operator: 'in',
                objects:  getObjects(filter, references).flatMap(rid => objects[rid] ?? []),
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
export function getFilter(
    objectType: Ontology.ObjectType,
    property:   Ontology.Property.ApiName,
    condition:  ObjectCondition,
): Filter.Property | null {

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
        condition.objects.map(({ rid }) => OObject.getPrimaryKey(rid)),
    )
}



export function describeReference(filter: Filter.Property, references: References, objects: Record<OObject.Rid, OObject.Meta>): string {

    if (filter.operator !== 'in')
        return describeCondition(filter)

    const selected = getObjects(filter, references)

    const titles = selected
        .slice(0, MAX_TITLES)
        .map(rid => objects[rid]?.title ?? OObject.getPrimaryKey(rid))

    if (selected.length > MAX_TITLES)
        titles.push(`${selected.length - MAX_TITLES} more`)

    return `is ${titles.join(' or ')}`
}
