import type { Ontology } from '@quarry/shared/domain'

export const CONDITIONS = {
    in:       'Is any of',
    contains: 'ID contains',
    present:  'Is present',
    missing:  'Is missing',
}

export type Operator = keyof typeof CONDITIONS

export type ObjectCondition =
    | {
        operator: 'in'
        objects:  Ontology.Object.Meta[]
    }
    | {
        operator: 'contains'
        value:    string
    }
    | { operator: 'present' | 'missing' }
