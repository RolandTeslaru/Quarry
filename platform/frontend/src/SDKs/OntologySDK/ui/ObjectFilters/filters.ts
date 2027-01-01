import { Ontology } from '@quarry/shared/domain'

import ObjectType = Ontology.ObjectType
import Filter     = Ontology.Query.Filter

// The object types a list of filters starts from. They are always its first filter.
export function getTypeRids([first]: readonly Filter[]): ObjectType.Rid[] {

    if (first && first.type === 'objectType')
        return first.rids

    return []
}
