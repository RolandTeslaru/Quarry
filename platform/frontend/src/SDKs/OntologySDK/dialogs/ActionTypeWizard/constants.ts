import type { FieldPath, UseFormReturn } from 'react-hook-form'
import { z } from 'zod'
import type { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import type { IconName } from '@quarry/standard-ui/icons'
import { Foundations, Library, Ontology } from '@quarry/shared/domain'

import ActionType = Ontology.ActionType
import Property = Ontology.Property

export type Kind = ActionType.Kind

// Where a property's new value comes from, as the mapping step offers it. `none`: the action doesn't write it.
export const Source = z.enum(['parameter', 'static', 'current-user', 'current-time', 'generated', 'none'])
export type  Source = z.infer<typeof Source>

// One property's row of the mapping step. Its name and type are the property's: its parameter is built from them.
const MappingRow = z.object({
    displayName: z.string(),
    type:        Property.Type,
    source:      Source,
    required:    z.boolean(),       // a parameter's
    value:       z.string(),        // a static value, as typed
})
export type MappingRow = z.infer<typeof MappingRow>

// The parameter that picks the object to change: named after its object type.
const ObjectParameter = z.object({
    apiName:     ActionType.Parameter.ApiName,
    displayName: z.string(),
})

// The create request as the wizard builds it, with the form's messages: a kind and a row per property, until it's
// submitted.
const Values = Ontology.API.ActionType.Create.Request
    .omit({ parameters: true, effects: true })
    .extend({
        objectTypeRid:   z.string({ error: 'Choose an object type' }).pipe(Ontology.ObjectType.Rid),
        kind:            ActionType.Kind,
        objectParameter: ObjectParameter,
        mappings:        z.record(Property.ApiName, MappingRow),
        parentRid:       z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
        name:            z.string().trim().min(1, 'Give it a name').pipe(Library.Resource.Name),
        apiName:         z.string().trim().min(1, 'Give it an API name').pipe(ActionType.ApiName),
        description:     z.string().trim().transform(value => value || null),
    })

export const Schema = Values
    .superRefine((values, context) => {
        for (const [apiName, row] of Object.entries(values.mappings)) {
            if (row.source !== 'static' || isValidStatic(row))
                continue

            context.addIssue({
                code:    'custom',
                path:    ['mappings', apiName, 'value'],
                message: STATIC_MESSAGES[row.type],
            })
        }
    })
    .transform(getRequest)

export type FormInput  = z.input<typeof Schema>
export type FormOutput = z.output<typeof Schema>

export type ActionTypeForm = UseFormReturn<FormInput, unknown, FormOutput>



export const STEPS = [
    {
        id:          'action-type',
        title:       'Action type',
        description: 'The object type it changes, and what it does: create, change or delete its objects.',
    },
    {
        id:          'mapping',
        title:       'Mapping',
        description: 'For each property, where its new value comes from when someone runs the action: a field in its form, or a fixed value.',
    },
    {
        id:          'metadata',
        title:       'Metadata',
        description: 'Its name: what people see, and what code calls it.',
    },
    {
        id:          'location',
        title:       'Save location',
        description: 'Where it’s kept in the Library.',
    },
] as const satisfies readonly DialogSDK.WizardTemplate.Step[]

export type StepId = (typeof STEPS)[number]['id']

// A delete writes no properties: nothing to map.
export const DELETE_STEPS = STEPS.filter(step => step.id !== 'mapping')

// What each step asks for: validated before Next leaves it.
export const FIELDS: Record<StepId, FieldPath<FormInput>[]> = {
    'action-type': ['objectTypeRid', 'kind'],
    'mapping':     ['mappings'],
    'metadata':    ['ui', 'name', 'apiName', 'description'],
    'location':    ['parentRid'],
}

export const KINDS: Record<Kind, { icon: IconName; title: string; description: string; verb: string }> = {
    'create': {
        icon:        'cube-add',
        title:       'Create object',
        description: 'Adds a new object, with the values filled in its form.',
        verb:        'Create',
    },
    'modify': {
        icon:        'edit',
        title:       'Modify object',
        description: 'Changes an object picked in its form. Only the properties you map are changed.',
        verb:        'Modify',
    },
    'create-or-modify': {
        icon:        'insert',
        title:       'Modify or create object',
        description: 'Changes the object picked in its form, or adds a new one when none is picked.',
        verb:        'Create or modify',
    },
    'delete': {
        icon:        'cube-remove',
        title:       'Delete object',
        description: 'Deletes the object picked in its form.',
        verb:        'Delete',
    },
}

export const SOURCES: Record<Exclude<Source, 'parameter'>, { icon: IconName; title: string; description: string }> = {
    'static': {
        icon:        'text-highlight',
        title:       'Static value',
        description: 'The same value every time, never in the form.',
    },
    'current-user': {
        icon:        'person',
        title:       'Current user',
        description: 'Who submits it.',
    },
    'current-time': {
        icon:        'time',
        title:       'Current time',
        description: 'When it runs.',
    },
    'generated': {
        icon:        'generate',
        title:       'Generated ID',
        description: 'A new UUID for each new object.',
    },
    'none': {
        icon:        'disable',
        title:       'Not mapped',
        description: 'The action doesn’t write it.',
    },
}

// The icons an action type can take: what it does to an object.
export const ACTION_TYPE_ICONS: readonly IconName[] = [
    'send-message', 'cube-add', 'edit', 'insert', 'cube-remove', 'trash', 'tick-circle', 'cross-circle',
    'refresh', 'archive', 'duplicate', 'flag', 'tag', 'envelope', 'notifications', 'person',
    'lock', 'unlock', 'link', 'calendar', 'time', 'star', 'warning-sign', 'lightning',
]

const STATIC_MESSAGES: Record<Property.Type, string> = {
    string:    'Enter a value',
    integer:   'Enter a whole number',
    long:      'Enter a whole number',
    double:    'Enter a number',
    decimal:   'Enter a number',
    boolean:   'Choose true or false',
    date:      'Enter a date',
    timestamp: 'Enter a timestamp',
}



// Each property's row as a kind starts it: written from a parameter of its own, except a modify's primary key,
// which identifies the object instead. A new object's key is required. A delete writes none.
export function getMappingRows(objectType: Ontology.ObjectType, kind: Kind): FormInput['mappings'] {

    const rows: FormInput['mappings'] = {}

    if (kind === 'delete')
        return rows

    for (const [apiName, property] of Object.entries(objectType.properties)) {
        const isPrimaryKey = apiName === objectType.primaryKey

        let source: Source = 'parameter'

        if (kind === 'modify' && isPrimaryKey)
            source = 'none'

        rows[apiName] = {
            displayName: property.displayName,
            type:        property.type,
            source,
            required:    isPrimaryKey,
            value:       '',
        }
    }

    return rows
}



// What a property's value can come from, by its type. A new object must have a primary key, so a key is always
// mapped; a modify's key isn't offered at all.
export function getSources(type: Property.Type, isPrimaryKey: boolean): Source[] {

    const sources: Source[] = ['parameter', 'static']

    if (type === 'string')
        sources.push('current-user')

    if (type === 'timestamp')
        sources.push('current-time')

    if (isPrimaryKey && type === 'string')
        sources.push('generated')

    if (!isPrimaryKey)
        sources.push('none')

    return sources
}



// What the wizard suggests calling it: `Modify Supplier`.
export function getSuggestedName(kind: Kind, objectType: Ontology.ObjectType): string {
    return `${KINDS[kind].verb} ${objectType.name}`
}



// The rows as the request: a parameter per row the form asks for, after the object parameter, and the effect: the action type's first.
function getRequest(values: z.output<typeof Values>): Ontology.API.ActionType.Create.Request {

    const { kind, objectTypeRid, objectParameter, mappings: rows, ...definition } = values

    const parameters: ActionType['parameters'] = {}
    const mappings: Record<Property.ApiName, ActionType.Mapping> = {}

    // First in the form: the object it acts on.
    if (kind !== 'create') {
        parameters[objectParameter.apiName] = {
            displayName:   objectParameter.displayName,
            description:   null,
            type:          'objectRef',
            objectTypeRid,
            required:      kind !== 'create-or-modify',
        }
    }

    for (const [apiName, row] of Foundations.getEntries(rows)) {
        // A parameter takes the property's API name: one parameter per property.
        const parameter = ActionType.Parameter.ApiName.parse(apiName)
        const mapping   = getMapping(parameter, row)

        if (!mapping)
            continue

        mappings[apiName] = mapping

        if (row.source !== 'parameter')
            continue

        parameters[parameter] = {
            displayName: row.displayName,
            description: null,
            type:        row.type,
            required:    row.required,
        }
    }

    const effect = getEffect(kind, objectTypeRid, objectParameter.apiName, mappings)

    return {
        ...definition,
        parameters,
        effects: [effect],
    }
}



// What a row maps its property to: its own parameter, or another source. None if it isn't mapped.
function getMapping(parameter: ActionType.Parameter.ApiName, row: MappingRow): ActionType.Mapping | null {

    switch (row.source) {
        case 'parameter':
            return { from: 'parameter', parameter }

        case 'static':
            return { from: 'static', value: getStaticValue(row) }

        case 'current-user':
        case 'current-time':
        case 'generated':
            return { from: row.source }

        case 'none':
            return null
    }
}



function getEffect(
    kind:            Kind,
    objectTypeRid:   Ontology.ObjectType.Rid,
    objectParameter: ActionType.Parameter.ApiName,
    mappings:        Record<Property.ApiName, ActionType.Mapping>,
): ActionType.Effect {

    switch (kind) {
        case 'create':
            return { kind, objectTypeRid, mappings }

        case 'modify':
        case 'create-or-modify':
            return { kind, objectTypeRid, objectParameter, mappings }

        case 'delete':
            return { kind, objectTypeRid, objectParameter }
    }
}



// Whether a typed static value reads as its property's type. Empty is null, which fits any.
function isValidStatic({ type, value }: MappingRow): boolean {

    const text = value.trim()

    if (text === '')
        return true

    switch (type) {
        case 'integer':
        case 'long':
            return /^-?\d+$/.test(text)

        case 'double':
            return Number.isFinite(Number(text))

        case 'boolean':
            return text === 'true' || text === 'false'

        default:
            return true
    }
}



// A typed static value as its property stores it: numbers and booleans parsed; dates, timestamps and decimals as
// typed. Empty is null.
function getStaticValue({ type, value }: MappingRow): Property.Value {

    const text = value.trim()

    if (text === '')
        return null

    switch (type) {
        case 'integer':
        case 'long':
        case 'double':
            return Number(text)

        case 'boolean':
            return text === 'true'

        default:
            return text
    }
}
