import { Ontology } from '@quarry/shared/domain'

import ObjectType = Ontology.ObjectType
import Filter     = Ontology.Query.Filter
import LinkType   = Ontology.LinkType

export function getTypeName(types: Record<ObjectType.Rid, ObjectType.Meta>, rid: ObjectType.Rid): string {

    const type = types[rid]

    if (!type)
        return '…'

    return type.name
}



export function getPropertyName(
    objectType: ObjectType | undefined,
    property:   Ontology.Property.ApiName,
): string {

    if (!objectType)
        return property

    const definition = objectType.properties[property]

    if (!definition)
        return property

    return definition.displayName
}



// A link is named after the side it's followed from. Followed both ways, it has both names.
export function getLinkName(link: LinkType | undefined, direction: LinkType.Direction): string {

    if (!link)
        return '…'

    const names = LinkType.getSides(direction).map(side => link.sides[side].displayName)

    return [...new Set(names)].join(' / ')
}



export function getValueName(value: NonNullable<Ontology.Property.Value>): string {
    return value === '' ? 'Empty string' : String(value)
}



// The rest of a sentence that starts with a property: "is Active", "contains “Embraer”".
export function describeCondition(filter: Filter.Property): string {
    switch (filter.operator) {
        case 'missing':
            return 'is missing'
        case 'present':
            return 'is present'
        case 'in':
            return 'is ' + filter.values.map(getValueName).join(' or ')
        case 'contains':
            return `contains “${filter.value}”`
        case 'range': {
            const bounds = []

            if (filter.from !== undefined)
                bounds.push(`≥ ${filter.from}`)

            if (filter.to !== undefined)
                bounds.push(`< ${filter.to}`)

            return bounds.join(' and ')
        }
    }
}
