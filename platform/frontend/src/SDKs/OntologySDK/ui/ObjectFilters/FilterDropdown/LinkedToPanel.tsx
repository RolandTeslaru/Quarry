import { Ontology } from '@quarry/shared/domain'
import { LinkTypeSelector, type LinkTypeSelection } from '../../LinkTypeSelector'
import { getTypeRids } from '../filters'
import { ObjectFiltersContext } from '../sdk/context'

import Filter     = Ontology.Query.Filter
import ObjectType = Ontology.ObjectType
import Scope      = Ontology.Query.Scope

interface Props {
    position:      number
    objectTypeRid: ObjectType.Rid
    onBack?:       () => void
    onClose:       () => void
}

const NEW_FILTER: Filter.LinkedTo = {
    type:        'linkedTo',
    targetScope: Scope.parse({}),
}



// Keeps the objects with a link to others, whichever links and object types are chosen.
export function LinkedToPanel({ position, objectTypeRid, onBack, onClose }: Props) {

    const [existing, actions] = ObjectFiltersContext.useStore((s, sdk) => [s.filters[position], sdk.actions])

    let filter = NEW_FILTER
    let value: LinkTypeSelection | undefined

    if (existing && existing.type === 'linkedTo') {
        filter = existing
        value  = {
            toObjectTypeRids: getTypeRids(existing.targetScope.filters),
            links:            existing.links ?? [],
        }
    }

    function handleChange({ toObjectTypeRids, links }: LinkTypeSelection) {
        const next: Filter.LinkedTo = {
            ...filter,
            targetScope: withObjectTypes(filter.targetScope, toObjectTypeRids),
            links:       undefined,
        }

        // No links chosen means any link, which the filter stores as undefined.
        if (links.length)
            next.links = links

        actions.set(position, next)
    }

    return (
        <LinkTypeSelector
            title='Linked to'
            fromObjectTypeRids={[objectTypeRid]}
            value={value}
            onChange={handleChange}
            onBack={onBack}
            onClose={onClose}
        />
    )
}



// A scope lists its object types first. The filters after them stay as they were.
function withObjectTypes(scope: Scope, rids: ObjectType.Rid[]): Scope {

    const filters = [...scope.filters]
    const [first] = filters

    if (first && first.type === 'objectType')
        filters.shift()

    if (rids.length)
        filters.unshift({
            type: 'objectType',
            rids,
        })

    return { ...scope, filters }
}
