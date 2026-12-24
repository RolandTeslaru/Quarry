import { Ontology } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ConstellationSDK } from '../../../sdk'



export function Relationships() {

    const starts = ConstellationSDK.useStore(state => ConstellationSDK.selectors.getSelectedObjects(state.constellation!))

    const [, [neighbors]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.neighbors({ starts })],
    )

    if (neighbors.isPending)
        return <ContextMenu.Label>Loading relationships…</ContextMenu.Label>

    if (neighbors.isError)
        return <ContextMenu.Label>Couldn’t load relationships</ContextMenu.Label>

    if (neighbors.data.partial)
        return <ContextMenu.Label>Too many to list · Search from here instead</ContextMenu.Label>

    return (
        <>
            {neighbors.data.relationships.map(({ hop, target, links, count }) => (
                <ContextMenu.Item
                    key={Ontology.Wayfinder.Hop.getKey(hop)}
                    disabled={!count}
                    onSelect={() => ConstellationSDK.actions.graph.connect(links)}
                >
                    <ObjectTypeIcon ui={target.ui} size={18} />
                    {hop.name}
                    <span className='ml-auto pl-2 type-secondary tabular-nums'>{count}</span>
                </ContextMenu.Item>
            ))}
        </>
    )
}
