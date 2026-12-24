import { Ontology } from '@quarry/shared/domain'
import type { ConstellationSDK } from './sdk'



export function createView(): ConstellationSDK.View {
    return {
        sidebar:      true,
        details:      null,
        search:       {
            id:     0,
            search: Ontology.Wayfinder.createSearch(),
        },
        arrangements: 0,
        traversing:   false,
    }
}
