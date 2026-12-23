import { createContext, useContext } from 'react'
import type { Constellation, Ontology } from '@quarry/shared/domain'
import type { Layout } from '@/components/Graph/layouts'

export type Traversal = 'all' | 'canvas' | 'shortest' | 'shared'

interface Actions {
    add:     () => void
    arrange: (layout: Layout) => void
    pending: boolean
    search:  () => void
    follow:  (mode: Traversal) => void
    rid:     Constellation.Rid
    starts:  Ontology.Object.Reference[]
    inspect: () => void
    linked:  (extend: boolean) => void
    remove:  () => void
}

export const CanvasActions = createContext<Actions | null>(null)



export function useCanvasActions() {
    const actions = useContext(CanvasActions)

    if (!actions)
        throw new Error('Canvas actions require a constellation')

    return actions
}
