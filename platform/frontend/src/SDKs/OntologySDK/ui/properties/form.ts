import { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'

// A role follows its row while the API name is empty or temporarily duplicates another name.
const PropertyRow = Ontology.Property.Schema.extend({
    rowId:       z.string(),
    column:      z.string().min(1, 'Choose a column'),
    displayName: z.string().trim().min(1, 'Give it a name'),
    apiName:     z.string().trim().min(1, 'Give it an API name').pipe(Ontology.Property.ApiName),
})

export const PropertiesFields = {
    primaryKey:    z.string(),
    titleProperty: z.string(),
    properties:    PropertyRow.array().min(1, 'Add at least one property'),
}

const PropertiesSchema = z.object(PropertiesFields)

export type PropertiesInput = z.input<typeof PropertiesSchema>

export const EditPropertiesSchema = PropertiesSchema.transform(getPropertyDefinition)



export function getPropertyDefinition(values: z.output<typeof PropertiesSchema>, context: z.RefinementCtx) {

    const properties: Ontology.ObjectType['properties'] = {}
    const names:      Record<string, Ontology.Property.ApiName> = {}

    for (const [index, row] of values.properties.entries()) {
        const { rowId, apiName, ...property } = row

        if (Object.hasOwn(properties, apiName))
            context.addIssue({
                code:    'custom',
                path:    ['properties', index, 'apiName'],
                message: 'Another property has this API name',
            })

        properties[apiName] = property
        names[rowId] = apiName
    }

    const primaryKey    = names[values.primaryKey]
    const titleProperty = names[values.titleProperty]

    if (!primaryKey)
        context.addIssue({
            code:    'custom',
            path:    ['primaryKey'],
            message: 'Choose the property that identifies an object',
        })

    if (!titleProperty)
        context.addIssue({
            code:    'custom',
            path:    ['titleProperty'],
            message: 'Choose the property shown as an object’s title',
        })

    return {
        primaryKey,
        titleProperty,
        properties,
    }
}



export function getPropertyDefaults(objectType: Ontology.ObjectType): PropertiesInput {
    return {
        primaryKey:    objectType.primaryKey,
        titleProperty: objectType.titleProperty,
        properties:    Object.entries(objectType.properties).map(([apiName, property]) => ({
            rowId: apiName,
            apiName,
            ...property,
        })),
    }
}
