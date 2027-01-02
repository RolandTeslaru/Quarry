import type { FieldPath } from 'react-hook-form'
import type { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { LocationStep } from '../LocationStep'
import { ActionTypeStep } from './action-type-step'
import type { FormInput } from './constants'
import { MappingStep } from './mapping-step'
import { MetadataStep } from './metadata-step'

export const STEPS = [
    {
        id:          'action-type',
        title:       'Action type',
        description: 'The object type it changes, and what it does: create, change or delete its objects.',
        fields:      ['objectTypeRid', 'kind'],
        component:   ActionTypeStep,
    },
    {
        id:          'mapping',
        title:       'Mapping',
        description: 'For each property, where its new value comes from when someone runs the action: a field in its form, or a fixed value.',
        fields:      ['mappings'],
        component:   MappingStep,
    },
    {
        id:          'metadata',
        title:       'Metadata',
        description: 'Its name: what people see, and what code calls it.',
        fields:      ['ui', 'name', 'apiName', 'description'],
        component:   MetadataStep,
    },
    {
        id:          'location',
        title:       'Save location',
        description: 'Where it’s kept in the Library.',
        fields:      ['parentRid'],
        component:   LocationStep,
    },
] as const satisfies readonly DialogSDK.WizardTemplate.Step<FieldPath<FormInput>>[]

export type Step = (typeof STEPS)[number]

// A delete writes no properties: nothing to map.
export const DELETE_STEPS = STEPS.filter(step => step.id !== 'mapping')
