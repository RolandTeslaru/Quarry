import { Ontology } from '@quarry/shared/domain'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../../../sdk'



export function Relationships() {

    const starts = ConstellationSDK.useStore(state => ConstellationSDK.selectors.getSelectedObjects(state.constellation!))

    const [, [neighbors]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.getNeighbors({ starts })],
    )

    if (neighbors.isPending)
        return <ContextMenu.Label>Loading relationships…</ContextMenu.Label>

    if (neighbors.isError)
        return <ContextMenu.Label>Couldn’t load relationships</ContextMenu.Label>

    if (neighbors.data.partial)
        return <ContextMenu.Label>Too many to list · Start from here instead</ContextMenu.Label>

    if (!neighbors.data.relationships.length)
        return <ContextMenu.Label>No links</ContextMenu.Label>

    return (
        <>
            {neighbors.data.relationships.map(({ hop, target, links, count }) => (
                <ContextMenu.Item
                    key={Ontology.Wayfinder.Hop.getKey(hop)}
                    onSelect={() => ConstellationSDK.actions.graph.connect(links)}
                >
                    <ObjectTypeIcon ui={target.ui} size={18} className='-mx-px' />
                    {hop.name}
                    <Badge variant='secondary' className='ml-auto bg-foreground/10 tabular-nums'>{number(count)}</Badge>
                </ContextMenu.Item>
            ))}
        </>
    )
}
