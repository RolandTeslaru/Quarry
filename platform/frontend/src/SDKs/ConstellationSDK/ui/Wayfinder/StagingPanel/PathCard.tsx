import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { ConstellationSDK } from '../../../sdk'
import { getLinkCount } from './format'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

interface Props {
    relationships: Wayfinder.Relationships
    path:          Wayfinder.Path
    index:         number
}



// One path, Aircraft → Operator → Owns, and what it found.
export function PathCard({ relationships, path, index }: Props) {

    const { types, hops } = relationships

    const [isIncluded, isLocked, result] = ConstellationSDK.useStore(({ wayfinder }) => {
        const { included, results, running } = wayfinder.run!

        return [
            included.has(index),
            running || Object.keys(results).length > 0,
            results[index],
        ]
    })

    const names: Record<string, string> = {}

    for (const hop of hops)
        names[Hop.getKey(hop)] = hop.name

    const labels = path.hops.map(hop => names[Hop.getKey(hop)])

    return (
        <label className='surface flex items-start gap-2 rounded-md border p-3 text-sm'>
            <Checkbox
                className='mt-0.5'
                checked={isIncluded}
                disabled={isLocked}
                onCheckedChange={() => ConstellationSDK.actions.wayfinder.togglePath(index)}
            />
            <span className='min-w-0 wrap-anywhere'>
                {types[path.start.objectTypeRid].name} → {labels.join(' → ')}
                {result && (
                    <span className='mt-1 block type-secondary'>
                        {result.error ?? getLinkCount(result.links.length)}
                        {result.partial && ' · Partial results'}
                    </span>
                )}
            </span>
        </label>
    )
}
