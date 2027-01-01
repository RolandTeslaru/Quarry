import { Ontology } from '@quarry/shared/domain'
import { getChosenLinks, type ChosenLinks, type State } from './state'

import LinkType   = Ontology.LinkType
import ObjectType = Ontology.ObjectType

export type LinkTypeSelectorSelectors = typeof selectors

export const selectors = {

    canPickTargets(s: State): boolean {
        return s.options.toObjectTypeRids === undefined
    },

    getTargetObjectTypeRids(s: State): ObjectType.Rid[] {
        return s.options.toObjectTypeRids ?? s.targetRids
    },

    // The way that leads from the starting types to the targets. When both do, it's whichever is shown.
    getDirection(s: State, { rid, sides }: LinkType): LinkType.Direction {

        // A ticked link keeps the direction it was ticked with.
        if (s.links[rid])
            return s.links[rid].direction

        const from = sides.from.objectTypeRid
        const to   = sides.to.objectTypeRid

        const starts  = s.options.fromObjectTypeRids
        const targets = selectors.getTargetObjectTypeRids(s)

        const leadsForward = starts.includes(from) && targets.includes(to)
        const leadsReverse = starts.includes(to) && targets.includes(from)

        if (leadsForward && leadsReverse)
            return s.direction

        if (leadsForward)
            return 'forward'

        return 'reverse'
    },

    // A new choice can be applied as it is. Another has to change something.
    canApply(s: State): boolean {
        const { value } = s.options

        if (!value)
            return true

        return getKey(s.targetRids, s.links) !== getKey(value.toObjectTypeRids, getChosenLinks(value.links))
    },
}



// The same for the same ticks, in whatever order they were made.
function getKey(targetRids: ObjectType.Rid[], links: ChosenLinks): string {
    return JSON.stringify([
        [...targetRids].sort(),
        Object.entries(links).sort(),
    ])
}
