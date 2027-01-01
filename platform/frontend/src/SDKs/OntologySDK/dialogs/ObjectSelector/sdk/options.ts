import { Ontology } from '@quarry/shared/domain'
import type { ObjectCondition, Operator } from './conditions'

import OObject = Ontology.Object

interface SingleSelection {
    multiple:          false
    conditions?:       undefined
    initialSelection?: OObject.Meta | null
    onSelect:          (object: OObject.Meta) => void
}

interface MultipleSelection {
    multiple?:         true
    conditions?:       undefined
    initialSelection?: readonly OObject.Meta[]
    onSelect:          (objects: OObject.Meta[]) => void
}

// Returns a condition on the objects' key instead of the objects themselves.
interface ConditionSelection {
    multiple?:         undefined
    conditions:        readonly Operator[]
    property:          string
    initialCondition?: ObjectCondition
    onSelect:          (condition: ObjectCondition) => void
}

export type ObjectSelectorOptions = (SingleSelection | MultipleSelection | ConditionSelection) & {
    actionLabel?: string
    filters?:     Ontology.Query.Filter[]
}

interface Initial {
    objects:  readonly OObject.Meta[]
    operator: Operator
    value:    string        // for "contains"
}



export function getInitial(options: ObjectSelectorOptions): Initial {

    const initial: Initial = {
        objects:  [],
        operator: 'in',
        value:    '',
    }

    if (options.conditions) {
        const { initialCondition } = options

        if (initialCondition)
            initial.operator = initialCondition.operator

        if (initialCondition?.operator === 'in')
            initial.objects = initialCondition.objects

        if (initialCondition?.operator === 'contains')
            initial.value = initialCondition.value
    }
    else if (options.multiple === false) {
        if (options.initialSelection)
            initial.objects = [options.initialSelection]
    }
    else if (options.initialSelection) {
        initial.objects = options.initialSelection
    }

    return initial
}
