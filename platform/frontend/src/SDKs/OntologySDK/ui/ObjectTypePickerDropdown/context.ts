import { createContext } from 'react'
import type { Ontology } from '@quarry/shared/domain'

type Rid = Ontology.ObjectType.Rid

// The open picker: what's chosen so far, and what can be done with it.
export interface PickerValue {
    multiple?:     boolean
    include?:      (rid: Rid) => boolean
    changeNotice?: string
    chosen:        Rid[]
    changed:       boolean
    tab:           string        // all or selected
    onChoose:      (rid: Rid) => void
    onTabChange:   (tab: string) => void
    onApply:       () => void
    onCancel:      () => void
}

export const PickerContext = createContext<PickerValue>(null!)
