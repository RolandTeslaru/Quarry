import { Ontology } from '@quarry/shared/domain'

import Filter     = Ontology.Query.Filter
import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType

// None chosen means any. The object types stay empty when they're decided elsewhere.
export interface LinkTypeSelection {
    toObjectTypeRids: ObjectType.Rid[]
    links:            Filter.LinkedTo.Link[]
}

export interface LinkTypeSelectorOptions {
    fromObjectTypeRids: ObjectType.Rid[]

    // The object types to lead to, when that's already decided. Left out, they're picked here.
    toObjectTypeRids?: ObjectType.Rid[]

    // Which link types to offer. All of them, unless said otherwise.
    include?: (rid: LinkType.Rid) => boolean

    // Left out for a new choice, which can be applied as it is.
    value?: LinkTypeSelection

    onChange: (value: LinkTypeSelection) => void
    onClose:  () => void
}
